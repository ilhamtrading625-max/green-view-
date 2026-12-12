// Import a supplier's own account statement (e.g. Biocos' ledger of our account) from a CSV file.
//
// Flow: upload → every row checked (dates, amounts, running balance, invoice lines add up, duplicates)
//       → preview → owner confirms with the exchange rate → documents saved as history (original dates and
//       numbers kept, marked "historical"), missing products created, closing balance posted as opening balance.
// Nothing is saved if any check fails. The original file is kept for audit.
import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import type { Db } from '../db/types.ts';
import { insert, update } from '../db/types.ts';
import { audit } from './audit.ts';
import { requirePermission, type User } from './auth.ts';
import { createProduct } from './products.ts';
import { supplierOpening } from './fx.ts';
import { assertDate, BusinessError, fromPaisa, nowLocal, toPaisa } from './util.ts';

export const REQUIRED_COLUMNS = ['record', 'date', 'doc_no', 'doc_type', 'particulars', 'product', 'pcs_per_carton', 'cartons', 'qty_pcs', 'rate_pkr', 'amount_pkr', 'debit_pkr', 'credit_pkr', 'balance_pkr'];
const TYPES: Record<string, string> = { 'Sale Invoice': 'invoice', Receipt: 'receipt', 'Credit Note': 'credit_note', 'Credit Adj.': 'credit_adjustment' };

/** Minimal RFC 4180 CSV reader (quoted fields, commas and quotes inside quotes, CRLF). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let q = false;
  const s = text.replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '"') { if (s[i + 1] === '"') { field += '"'; i++; } else q = false; } else field += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some((v) => v !== '')) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some((v) => v !== '')) rows.push(row);
  return rows;
}

export interface StmtLine { kind: 'item' | 'note'; name: string; product: string | null; pcs: number | null; cartons: number | null; qty: number; rate: number; amount: number }
export interface StmtDoc { date: string; docNo: string; type: string; particulars: string; cartons: number | null; qty: number; debit: number; credit: number; balance: number; lines: StmtLine[] }
export interface StmtCheck { docs: StmtDoc[]; errors: string[]; warnings: string[]; opening: number; closing: number; firstDate: string | null; lastDate: string | null; products: string[] }

const amount = (v: string, field: string, errors: string[], row: number): number => {
  const t = v.trim();
  if (t === '') return 0;
  if (!/^-?\d+(\.\d+)?$/.test(t)) { errors.push(`Row ${row}: ${field} "${v}" is not a number.`); return 0; }
  return Number(t);
};

/** Reads and checks the statement. Money is compared in whole paisa. */
export function checkStatement(text: string): StmtCheck {
  const rows = parseCsv(text);
  const errors: string[] = [];
  const warnings: string[] = [];
  if (!rows.length) return { docs: [], errors: ['The file is empty.'], warnings, opening: 0, closing: 0, firstDate: null, lastDate: null, products: [] };
  const head = rows[0].map((h) => h.trim().toLowerCase());
  const missing = REQUIRED_COLUMNS.filter((c) => !head.includes(c));
  if (missing.length) return { docs: [], errors: [`Missing columns: ${missing.join(', ')}. Use the statement file prepared for this system.`], warnings, opening: 0, closing: 0, firstDate: null, lastDate: null, products: [] };
  const col = (r: string[], name: string) => (r[head.indexOf(name)] ?? '').trim();

  const docs: StmtDoc[] = [];
  const byNo = new Map<string, StmtDoc>();
  rows.slice(1).forEach((r, i) => {
    const n = i + 2;
    const rec = col(r, 'record').toUpperCase();
    const docNo = col(r, 'doc_no');
    if (!docNo) { errors.push(`Row ${n}: document number is empty.`); return; }
    if (rec === 'DOC') {
      const date = col(r, 'date');
      try { assertDate(date); } catch { errors.push(`Row ${n}: invalid date "${date}".`); return; }
      const type = TYPES[col(r, 'doc_type')];
      if (!type) { errors.push(`Row ${n}: unknown document type "${col(r, 'doc_type')}".`); return; }
      if (byNo.has(docNo)) { errors.push(`Row ${n}: document ${docNo} appears twice in the file.`); return; }
      const d: StmtDoc = {
        date, docNo, type, particulars: col(r, 'particulars').slice(0, 500),
        cartons: col(r, 'cartons') ? amount(col(r, 'cartons'), 'cartons', errors, n) : null,
        qty: amount(col(r, 'qty_pcs'), 'qty', errors, n),
        debit: amount(col(r, 'debit_pkr'), 'debit', errors, n), credit: amount(col(r, 'credit_pkr'), 'credit', errors, n),
        balance: amount(col(r, 'balance_pkr'), 'balance', errors, n), lines: [],
      };
      if (d.debit < 0 || d.credit < 0) errors.push(`Row ${n}: debit and credit cannot be negative.`);
      if (type === 'invoice' && !(d.debit > 0)) errors.push(`Row ${n}: invoice ${docNo} has no amount.`);
      if (type !== 'invoice' && !(d.credit > 0)) errors.push(`Row ${n}: ${docNo} has no credit amount.`);
      docs.push(d);
      byNo.set(docNo, d);
    } else if (rec === 'LINE' || rec === 'NOTE') {
      const d = byNo.get(docNo);
      if (!d) { errors.push(`Row ${n}: line belongs to ${docNo}, which is not above it.`); return; }
      const name = col(r, 'particulars').slice(0, 300);
      if (!name) { errors.push(`Row ${n}: line has no description.`); return; }
      d.lines.push({
        kind: rec === 'NOTE' ? 'note' : 'item', name, product: col(r, 'product') || null,
        pcs: col(r, 'pcs_per_carton') ? Math.round(amount(col(r, 'pcs_per_carton'), 'pcs per carton', errors, n)) : null,
        cartons: col(r, 'cartons') ? amount(col(r, 'cartons'), 'cartons', errors, n) : null,
        qty: amount(col(r, 'qty_pcs'), 'qty', errors, n), rate: amount(col(r, 'rate_pkr'), 'rate', errors, n),
        amount: rec === 'NOTE' ? 0 : amount(col(r, 'amount_pkr'), 'amount', errors, n),
      });
    } else {
      errors.push(`Row ${n}: record must be DOC, LINE or NOTE.`);
    }
  });

  // Dates in order, running balance, invoice lines add up.
  let bal: number | null = null;
  let opening = 0;
  let prevDate = '';
  for (const d of docs) {
    if (d.date < prevDate) errors.push(`${d.docNo}: date ${d.date} is earlier than the row above it.`);
    prevDate = d.date;
    if (bal === null) { opening = fromPaisa(toPaisa(d.balance) - toPaisa(d.debit) + toPaisa(d.credit)); bal = toPaisa(opening); }
    bal = bal + toPaisa(d.debit) - toPaisa(d.credit);
    if (bal !== toPaisa(d.balance)) {
      errors.push(`${d.docNo} (${d.date}): balance should be ${fromPaisa(bal).toFixed(2)} but the file says ${d.balance.toFixed(2)}.`);
      bal = toPaisa(d.balance);
    }
    const items = d.lines.filter((l) => l.kind === 'item');
    const sum = items.reduce((s, l) => s + toPaisa(l.amount), 0);
    if (d.type === 'invoice') {
      if (!items.length) warnings.push(`${d.docNo}: invoice has no product lines.`);
      else if (sum !== toPaisa(d.debit)) errors.push(`${d.docNo}: product lines add up to ${fromPaisa(sum).toFixed(2)} but the invoice is ${d.debit.toFixed(2)}.`);
      for (const l of items) {
        if (!l.product) errors.push(`${d.docNo}: line "${l.name}" has no product name.`);
        if (l.qty > 0 && l.rate > 0 && Math.abs(l.qty * l.rate - l.amount) > 1) {
          warnings.push(`${d.docNo} ${l.name}: ${l.qty} × ${l.rate} = ${(l.qty * l.rate).toFixed(2)}, but Biocos charged ${l.amount.toFixed(2)}.`);
        }
      }
    } else if (items.length && sum !== toPaisa(d.credit)) {
      warnings.push(`${d.docNo}: breakdown adds up to ${fromPaisa(sum).toFixed(2)}, posted ${d.credit.toFixed(2)} (difference ${fromPaisa(sum - toPaisa(d.credit)).toFixed(2)}).`);
    }
  }
  const products = [...new Set(docs.flatMap((d) => (d.type === 'invoice' ? d.lines.filter((l) => l.kind === 'item' && l.product).map((l) => l.product!) : [])))].sort();
  return {
    docs, errors, warnings, opening, closing: bal === null ? 0 : fromPaisa(bal),
    firstDate: docs[0]?.date ?? null, lastDate: docs[docs.length - 1]?.date ?? null, products,
  };
}

/** Step 1: check the file and keep it with its result. Nothing is posted yet. */
export async function stageStatement(db: Db, actor: User, supplierId: number, fileName: string, bytes: Uint8Array): Promise<number> {
  await requirePermission(db, actor, 'imports.upload');
  if (!bytes.length) throw new BusinessError('required', 'Choose the statement file (.csv).');
  if (bytes.length > 5 * 1024 * 1024) throw new BusinessError('too_large', 'The file is larger than 5 MB.');
  if (!/\.csv$/i.test(fileName)) throw new BusinessError('bad_type', 'Upload the statement as a .csv file.');
  const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  const chk = checkStatement(text);
  const sha = createHash('sha256').update(bytes).digest('hex');
  return db.tx(async (tx) => {
    if (!(await tx.one('SELECT id FROM suppliers WHERE id = ?', [supplierId]))) throw new BusinessError('not_found', 'Supplier not found.');
    const now = nowLocal();
    const existing = new Set((await tx.all<{ doc_no: string }>('SELECT doc_no FROM supplier_docs WHERE supplier_id = ?', [supplierId])).map((r) => r.doc_no));
    const dup = chk.docs.filter((d) => existing.has(d.docNo)).length;
    const batchId = await insert(tx, 'import_batches', {
      import_type: 'supplier_statement', status: chk.errors.length ? 'error' : 'validated',
      column_map: JSON.stringify({ supplier_id: supplierId, opening: chk.opening, closing: chk.closing, first: chk.firstDate, last: chk.lastDate, products: chk.products, errors: chk.errors.slice(0, 200), warnings: chk.warnings.slice(0, 200) }),
      total_rows: chk.docs.length, ok_rows: chk.docs.length - dup, error_rows: chk.errors.length, duplicate_rows: dup, skipped_rows: 0,
      created_by: actor.id, created_at: now, updated_at: now,
    });
    await tx.run(
      'INSERT INTO import_files (import_batch_id, original_name, stored_path, sha256, size_bytes, created_at, data) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [batchId, fileName.slice(0, 255), `db:import_files/${batchId}`, sha, bytes.length, now, Buffer.from(bytes) as any]);
    let rowNo = 0;
    for (const d of chk.docs) {
      await insert(tx, 'import_rows', {
        import_batch_id: batchId, row_no: ++rowNo, raw_values: JSON.stringify(d), mapped_values: null,
        row_hash: createHash('sha256').update(`${supplierId}|${d.docNo}`).digest('hex'), status: existing.has(d.docNo) ? 'duplicate' : 'ok',
      });
    }
    await audit(tx, actor.id, 'import.staged', 'import_batches', batchId, null, { type: 'supplier_statement', file: fileName, docs: chk.docs.length, errors: chk.errors.length, duplicates: dup });
    return batchId;
  });
}

export interface StagedSummary {
  id: number; status: string; supplierId: number; fileName: string; opening: number; closing: number; first: string | null; last: string | null;
  docs: number; duplicates: number; errors: string[]; warnings: string[]; products: string[]; newProducts: string[];
  byYear: Array<{ year: string; invoices: number; sales: number; receipts: number; payments: number; credits: number; closing: number }>;
  byType: Record<string, number>;
}

export async function stagedSummary(db: Db, batchId: number): Promise<StagedSummary | null> {
  const b = await db.one<{ id: number; status: string; column_map: string; total_rows: number; duplicate_rows: number; import_type: string }>(
    'SELECT id, status, column_map, total_rows, duplicate_rows, import_type FROM import_batches WHERE id = ?', [batchId]);
  if (!b || b.import_type !== 'supplier_statement') return null;
  const meta = JSON.parse(b.column_map ?? '{}');
  const f = await db.one<{ original_name: string }>('SELECT original_name FROM import_files WHERE import_batch_id = ?', [batchId]);
  const docs = (await db.all<{ raw_values: string }>('SELECT raw_values FROM import_rows WHERE import_batch_id = ? ORDER BY row_no', [batchId])).map((r) => JSON.parse(r.raw_values) as StmtDoc);
  const years = new Map<string, { year: string; invoices: number; sales: number; receipts: number; payments: number; credits: number; closing: number }>();
  const byType: Record<string, number> = {};
  for (const d of docs) {
    const y = d.date.slice(0, 4);
    const e = years.get(y) ?? { year: y, invoices: 0, sales: 0, receipts: 0, payments: 0, credits: 0, closing: 0 };
    if (d.type === 'invoice') { e.invoices++; e.sales += d.debit; } else if (d.type === 'receipt') { e.receipts++; e.payments += d.credit; } else e.credits += d.credit;
    e.closing = d.balance;
    years.set(y, e);
    byType[d.type] = (byType[d.type] ?? 0) + 1;
  }
  const have = new Set((await db.all<{ name: string }>('SELECT name FROM products')).map((r) => r.name.toUpperCase()));
  const products: string[] = meta.products ?? [];
  return {
    id: b.id, status: b.status, supplierId: meta.supplier_id, fileName: f?.original_name ?? '', opening: meta.opening, closing: meta.closing,
    first: meta.first, last: meta.last, docs: b.total_rows, duplicates: b.duplicate_rows, errors: meta.errors ?? [], warnings: meta.warnings ?? [],
    products, newProducts: products.filter((p) => !have.has(p.toUpperCase())),
    byYear: [...years.values()].map((y) => ({ ...y, sales: fromPaisa(toPaisa(y.sales)), payments: fromPaisa(toPaisa(y.payments)), credits: fromPaisa(toPaisa(y.credits)) })),
    byType,
  };
}

async function nextSku(db: Db, used: Set<string>): Promise<string> {
  for (let n = 1; ; n++) {
    const sku = `BC-${String(n).padStart(3, '0')}`;
    if (used.has(sku)) continue;
    if (!(await db.one('SELECT id FROM products WHERE sku = ?', [sku]))) { used.add(sku); return sku; }
    used.add(sku);
  }
}

/**
 * Step 2: save the checked statement.
 * - documents and lines kept as history (source 'historical'); duplicates skipped
 * - products that do not exist yet are created (no prices; the owner sets them)
 * - closing balance posted once as the opening balance at the last statement date, at the given rate
 */
export async function postStatement(db: Db, actor: User, batchId: number, ratePer1000: number): Promise<{ saved: number; skipped: number; productsCreated: number; openingPosted: boolean; closing: number }> {
  await requirePermission(db, actor, 'imports.post');
  const sum = await stagedSummary(db, batchId);
  if (!sum) throw new BusinessError('not_found', 'Import not found.');
  if (sum.status === 'posted') throw new BusinessError('already_posted', 'This file has already been imported.');
  if (sum.status !== 'validated' || sum.errors.length) throw new BusinessError('has_errors', 'The file has errors. Fix them and upload again.');
  const rate = Number(ratePer1000) / 1000;
  if (!(rate > 0) || rate > 1000) throw new BusinessError('invalid_rate', 'Enter the rate: AFN for 1,000 PKR.');

  return db.tx(async (tx) => {
    const supplierId = sum.supplierId;
    const hadEntries = !!(await tx.one("SELECT l.id FROM journal_lines l WHERE l.party_type = 'supplier' AND l.party_id = ? LIMIT 1", [supplierId]));
    const rows = await tx.all<{ id: number; raw_values: string; status: string }>('SELECT id, raw_values, status FROM import_rows WHERE import_batch_id = ? ORDER BY row_no', [batchId]);
    const now = nowLocal();

    // Products first, so lines can point at them.
    const productIds = new Map<string, number>();
    for (const p of await tx.all<{ id: number; name: string }>('SELECT id, name FROM products')) productIds.set(p.name.toUpperCase(), p.id);
    let created = 0;
    const usedSkus = new Set<string>();
    for (const name of sum.products) {
      if (productIds.has(name.toUpperCase())) continue;
      const id = await createProduct(tx, actor, { sku: await nextSku(tx, usedSkus), name: name.slice(0, 200) });
      productIds.set(name.toUpperCase(), id);
      created++;
    }

    let saved = 0;
    let skipped = 0;
    for (const r of rows) {
      const d = JSON.parse(r.raw_values) as StmtDoc;
      if (await tx.one('SELECT id FROM supplier_docs WHERE supplier_id = ? AND doc_no = ?', [supplierId, d.docNo])) {
        skipped++;
        await tx.run("UPDATE import_rows SET status = 'duplicate' WHERE id = ?", [r.id]);
        continue;
      }
      const docId = await insert(tx, 'supplier_docs', {
        supplier_id: supplierId, doc_date: d.date, doc_no: d.docNo.slice(0, 60), doc_type: d.type, particulars: d.particulars || null,
        cartons: d.cartons, qty: d.qty || 0, currency: 'PKR', debit_fc: d.debit, credit_fc: d.credit, balance_fc: d.balance,
        source: 'historical', import_batch_id: batchId, created_by: actor.id, created_at: now, updated_at: now,
      });
      for (const l of d.lines) {
        await insert(tx, 'supplier_doc_lines', {
          supplier_doc_id: docId, kind: l.kind, product_id: l.product ? productIds.get(l.product.toUpperCase()) ?? null : null,
          name: l.name, pcs_per_carton: l.pcs, cartons: l.cartons, qty: l.qty || 0, rate_fc: l.rate || 0, amount_fc: l.amount || 0,
        });
      }
      await update(tx, 'import_rows', { status: 'posted', posted_type: 'supplier_docs', posted_id: docId }, 'id = ?', [r.id]);
      saved++;
    }

    // Opening balance = statement closing, at the last statement date (only once, before any other Biocos entry).
    let openingPosted = false;
    if (sum.last && !(await tx.one("SELECT id FROM exchange_rates WHERE rate_date = ? AND from_currency = 'PKR' AND to_currency = 'AFN'", [sum.last]))) {
      await insert(tx, 'exchange_rates', { rate_date: sum.last, from_currency: 'PKR', to_currency: 'AFN', rate, source: 'Statement import', note: sum.fileName.slice(0, 255), created_by: actor.id, created_at: now, updated_at: now });
    }
    if (!hadEntries && sum.closing !== 0 && sum.last) {
      await supplierOpening(tx, actor, { supplierId, date: sum.last, amountFc: sum.closing, rate, note: `Balance per Biocos statement (${sum.fileName})` });
      openingPosted = true;
    }
    await update(tx, 'import_batches', { status: 'posted', posted_at: now, ok_rows: saved, duplicate_rows: skipped, updated_at: now }, 'id = ?', [batchId]);
    await audit(tx, actor.id, 'import.posted', 'import_batches', batchId, null, { saved, skipped, productsCreated: created, openingPosted, closing: sum.closing, rate });
    return { saved, skipped, productsCreated: created, openingPosted, closing: sum.closing };
  });
}

/** History documents for the statement screen, newest first. */
export async function supplierHistory(db: Db, supplierId: number) {
  const docs = await db.all<{ id: number; doc_date: string; doc_no: string; doc_type: string; particulars: string | null; cartons: string | null; qty: string; debit_fc: string; credit_fc: string; balance_fc: string }>(
    'SELECT id, doc_date, doc_no, doc_type, particulars, cartons, qty, debit_fc, credit_fc, balance_fc FROM supplier_docs WHERE supplier_id = ? ORDER BY doc_date DESC, id DESC', [supplierId]);
  const lines = docs.length ? await db.all<{ supplier_doc_id: number; kind: string; name: string; pcs_per_carton: number | null; cartons: string | null; qty: string; rate_fc: string; amount_fc: string }>(
    `SELECT l.supplier_doc_id, l.kind, l.name, l.pcs_per_carton, l.cartons, l.qty, l.rate_fc, l.amount_fc FROM supplier_doc_lines l
       JOIN supplier_docs d ON d.id = l.supplier_doc_id WHERE d.supplier_id = ? ORDER BY l.id`, [supplierId]) : [];
  return docs.map((d) => ({
    ...d, date: String(d.doc_date).slice(0, 10), debit: Number(d.debit_fc), credit: Number(d.credit_fc), balance: Number(d.balance_fc),
    lines: lines.filter((l) => l.supplier_doc_id === d.id).map((l) => ({ kind: l.kind, name: l.name, pcs: l.pcs_per_carton, cartons: l.cartons === null ? null : Number(l.cartons), qty: Number(l.qty), rate: Number(l.rate_fc), amount: Number(l.amount_fc) })),
  }));
}
