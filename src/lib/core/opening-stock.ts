// Opening stock: the counted stock on the day the system starts, with cost (PKR, converted at one rate) and selling price (AFN).
// Two steps like the statement import: check + keep the file, then post once after the owner confirms.
import { createHash } from 'node:crypto';
import type { Db } from '../db/types.ts';
import { insert, update } from '../db/types.ts';
import { audit } from './audit.ts';
import { requirePermission, type User } from './auth.ts';
import { ACC } from './catalog.ts';
import { move, upsertBatch, warehouseByCode } from './inventory.ts';
import { postJournal } from './ledger.ts';
import { createProduct } from './products.ts';
import { parseCsv } from './supplier-import.ts';
import { assertDate, BusinessError, fromPaisa, nowLocal, r2, r4, toPaisa } from './util.ts';

export const STOCK_COLUMNS = ['code', 'stock_name', 'product', 'pcs_per_carton', 'qty', 'cost_pkr', 'sale_afn'];

export interface StockRow { line: number; code: string; stockName: string; product: string; pcs: number | null; qty: number; costPkr: number; saleAfn: number }
export interface StockCheck { rows: StockRow[]; errors: string[]; totalQty: number; totalPkr: number }

export function checkOpeningStock(text: string): StockCheck {
  const grid = parseCsv(text.replace(/^﻿/, '')).filter((r) => r.some((c) => c.trim() !== ''));
  const errors: string[] = [];
  const rows: StockRow[] = [];
  if (!grid.length) return { rows, errors: ['The file is empty.'], totalQty: 0, totalPkr: 0 };
  const head = grid[0].map((h) => h.trim().toLowerCase());
  const missing = STOCK_COLUMNS.filter((c) => !head.includes(c));
  if (missing.length) return { rows, errors: [`Missing columns: ${missing.join(', ')}.`], totalQty: 0, totalPkr: 0 };
  const col = (r: string[], c: string) => (r[head.indexOf(c)] ?? '').trim();
  const seen = new Map<string, number>();
  grid.slice(1).forEach((r, i) => {
    const line = i + 2;
    const product = col(r, 'product').toUpperCase().slice(0, 200);
    const qty = Number(col(r, 'qty') || 0);
    const costPkr = Number(col(r, 'cost_pkr') || 0);
    const saleAfn = Number(col(r, 'sale_afn') || 0);
    const pcsRaw = col(r, 'pcs_per_carton');
    if (!product) errors.push(`Line ${line}: product name is empty.`);
    if (!Number.isInteger(qty) || qty < 0) errors.push(`Line ${line}: quantity must be a whole number (0 or more).`);
    if (!Number.isFinite(costPkr) || costPkr < 0 || (qty > 0 && costPkr === 0)) errors.push(`Line ${line}: purchase cost is missing or wrong.`);
    if (!Number.isFinite(saleAfn) || saleAfn < 0) errors.push(`Line ${line}: sale price is wrong.`);
    if (product && seen.has(product)) errors.push(`Line ${line}: ${product} is already on line ${seen.get(product)}.`);
    if (product) seen.set(product, line);
    rows.push({ line, code: col(r, 'code').slice(0, 30), stockName: col(r, 'stock_name').slice(0, 200), product, pcs: pcsRaw ? Number(pcsRaw) || null : null, qty, costPkr, saleAfn });
  });
  if (!rows.length) errors.push('The file has no products.');
  return { rows, errors, totalQty: rows.reduce((s, r) => s + (r.qty || 0), 0), totalPkr: fromPaisa(rows.reduce((s, r) => s + toPaisa((r.qty || 0) * (r.costPkr || 0)), 0)) };
}

export async function stageOpeningStock(db: Db, actor: User, fileName: string, bytes: Uint8Array, date: string): Promise<number> {
  await requirePermission(db, actor, 'imports.upload');
  assertDate(date, 'stock count date');
  if (!bytes.length) throw new BusinessError('required', 'Choose the stock file (.csv).');
  if (bytes.length > 5 * 1024 * 1024) throw new BusinessError('too_large', 'The file is larger than 5 MB.');
  if (!/\.csv$/i.test(fileName)) throw new BusinessError('bad_type', 'Upload the stock list as a .csv file.');
  const chk = checkOpeningStock(new TextDecoder('utf-8', { fatal: false }).decode(bytes));
  return db.tx(async (tx) => {
    const now = nowLocal();
    const id = await insert(tx, 'import_batches', {
      import_type: 'opening_stock', status: chk.errors.length ? 'error' : 'validated',
      column_map: JSON.stringify({ date, errors: chk.errors.slice(0, 200), totalQty: chk.totalQty, totalPkr: chk.totalPkr }),
      total_rows: chk.rows.length, ok_rows: chk.rows.length, error_rows: chk.errors.length, duplicate_rows: 0, skipped_rows: 0,
      created_by: actor.id, created_at: now, updated_at: now,
    });
    await tx.run(
      'INSERT INTO import_files (import_batch_id, original_name, stored_path, sha256, size_bytes, created_at, data) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [id, fileName.slice(0, 255), `db:import_files/${id}`, createHash('sha256').update(bytes).digest('hex'), bytes.length, now, Buffer.from(bytes) as any]);
    let n = 0;
    for (const r of chk.rows) {
      await insert(tx, 'import_rows', { import_batch_id: id, row_no: ++n, raw_values: JSON.stringify(r), mapped_values: null, row_hash: createHash('sha256').update(`opening|${r.product}`).digest('hex'), status: 'ok' });
    }
    await audit(tx, actor.id, 'import.staged', 'import_batches', id, null, { type: 'opening_stock', file: fileName, rows: chk.rows.length, errors: chk.errors.length });
    return id;
  });
}

export interface OpeningSummary {
  id: number; status: string; date: string; fileName: string; rows: Array<StockRow & { exists: boolean }>; errors: string[];
  totalQty: number; totalPkr: number; alreadyPosted: boolean;
}

export async function openingStockSummary(db: Db, id: number): Promise<OpeningSummary | null> {
  const b = await db.one<{ id: number; status: string; column_map: string; import_type: string }>('SELECT id, status, column_map, import_type FROM import_batches WHERE id = ?', [id]);
  if (!b || b.import_type !== 'opening_stock') return null;
  const meta = JSON.parse(b.column_map ?? '{}');
  const f = await db.one<{ original_name: string }>('SELECT original_name FROM import_files WHERE import_batch_id = ?', [id]);
  const have = new Set((await db.all<{ name: string }>('SELECT name FROM products')).map((p) => p.name.toUpperCase()));
  const rows = (await db.all<{ raw_values: string }>('SELECT raw_values FROM import_rows WHERE import_batch_id = ? ORDER BY row_no', [id]))
    .map((r) => JSON.parse(r.raw_values) as StockRow).map((r) => ({ ...r, exists: have.has(r.product) }));
  const other = await db.one<{ id: number }>("SELECT id FROM import_batches WHERE import_type = 'opening_stock' AND status = 'posted' AND id <> ?", [id]);
  return { id: b.id, status: b.status, date: meta.date, fileName: f?.original_name ?? '', rows, errors: meta.errors ?? [], totalQty: meta.totalQty ?? 0, totalPkr: meta.totalPkr ?? 0, alreadyPosted: !!other };
}

async function nextSku(db: Db): Promise<string> {
  for (let n = 1; ; n++) {
    const sku = `BC-${String(n).padStart(3, '0')}`;
    if (!(await db.one('SELECT id FROM products WHERE sku = ?', [sku]))) return sku;
  }
}

/**
 * Post the checked stock once:
 * - each product's purchase cost (AFN) and selling price are set, with price history
 * - stock goes into the main warehouse as batch OPENING-<date>
 * - one journal entry: Dr Inventory, Cr Opening Balance Equity
 */
export async function postOpeningStock(db: Db, actor: User, id: number, ratePer1000: number): Promise<{ products: number; created: number; qty: number; value: number; entryId: number }> {
  await requirePermission(db, actor, 'imports.post');
  const s = await openingStockSummary(db, id);
  if (!s) throw new BusinessError('not_found', 'Import not found.');
  if (s.status === 'posted') throw new BusinessError('already_posted', 'This stock list has already been saved.');
  if (s.alreadyPosted) throw new BusinessError('already_posted', 'Opening stock has already been saved once. Use a stock count to correct it.');
  if (s.status !== 'validated' || s.errors.length) throw new BusinessError('has_errors', 'The file has errors. Fix them and upload again.');
  const rate = Number(ratePer1000) / 1000;
  if (!(rate > 0) || rate > 1000) throw new BusinessError('invalid_rate', 'Enter the rate: AFN for 1,000 PKR.');

  return db.tx(async (tx) => {
    const now = nowLocal();
    const wh = await warehouseByCode(tx, 'MAIN');
    const ids = new Map((await tx.all<{ id: number; name: string }>('SELECT id, name FROM products')).map((p) => [p.name.toUpperCase(), p.id] as const));
    let created = 0;
    let qtyTotal = 0;
    let value = 0; // paisa
    for (const r of s.rows) {
      let pid = ids.get(r.product);
      if (!pid) {
        pid = await createProduct(tx, actor, { sku: await nextSku(tx), name: r.product });
        ids.set(r.product, pid);
        created++;
      }
      const cost = r4(r.costPkr * rate);
      const sale = r2(r.saleAfn);
      const old = (await tx.one<{ purchase_price: string; retail_price: string; distributor_price: string }>('SELECT purchase_price, retail_price, distributor_price FROM products WHERE id = ?', [pid]))!;
      const changes: Array<[string, number, number]> = [];
      if (cost > 0 && r4(old.purchase_price) !== cost) changes.push(['purchase', Number(old.purchase_price), cost]);
      if (sale > 0 && r2(old.retail_price) !== sale) changes.push(['retail', Number(old.retail_price), sale]);
      if (sale > 0 && Number(old.distributor_price) === 0) changes.push(['distributor', 0, sale]);
      for (const [type, from, to] of changes) {
        await update(tx, 'products', { [`${type}_price`]: to, updated_at: now }, 'id = ?', [pid]);
        await insert(tx, 'product_price_history', { product_id: pid, price_type: type, old_price: from, new_price: to, effective_from: s.date, reason: 'Opening stock price list', created_by: actor.id, created_at: now, updated_at: now });
      }
      if (r.qty > 0) {
        const batchId = await upsertBatch(tx, { productId: pid, batchNo: `OPENING-${s.date}`, unitCost: cost, qty: r.qty, receivedDate: s.date, userId: actor.id, source: 'opening', importBatchId: id });
        await move(tx, pid, batchId, wh, r.qty, cost, { date: s.date, type: 'opening', refType: 'import_batches', refId: id, userId: actor.id, source: 'opening', importBatchId: id, notes: r.stockName || undefined });
        qtyTotal += r.qty;
        value += toPaisa(r.qty * cost);
      }
    }
    const total = fromPaisa(value);
    const entryId = await postJournal(tx, {
      date: s.date, memo: `Opening stock as counted on ${s.date} (${s.fileName})`, sourceType: 'opening_stock', sourceId: id, userId: actor.id, source: 'opening', importBatchId: id,
      lines: [{ account: ACC.inventory, debit: total, description: 'Opening stock' }, { account: ACC.openingEquity, credit: total, description: 'Opening stock' }],
    });
    await update(tx, 'import_batches', { status: 'posted', posted_at: now, updated_at: now }, 'id = ?', [id]);
    await audit(tx, actor.id, 'import.posted', 'import_batches', id, null, { type: 'opening_stock', products: s.rows.length, created, qty: qtyTotal, value: total, rate });
    return { products: s.rows.length, created, qty: qtyTotal, value: total, entryId };
  });
}
