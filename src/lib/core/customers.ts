// Customers (head-office): list with balances, details, statement, and the one-time import of opening balances (money they owe us).
import { createHash } from 'node:crypto';
import type { Db } from '../db/types.ts';
import { insert, update } from '../db/types.ts';
import { audit } from './audit.ts';
import { requirePermission, type User } from './auth.ts';
import { ACC } from './catalog.ts';
import { postJournal } from './ledger.ts';
import { parseCsv } from './supplier-import.ts';
import { assertDate, BusinessError, fromPaisa, nowLocal, toPaisa } from './util.ts';

export interface CustomerInput { name: string; phone?: string; address?: string; notes?: string; customer_type?: 'cash' | 'credit' }

function clean(i: CustomerInput) {
  const name = i.name.trim().replace(/\s+/g, ' ').slice(0, 150);
  if (!name) throw new BusinessError('required', 'Customer name is required.');
  const phone = (i.phone ?? '').replace(/[^\d+]/g, '').slice(0, 30) || null;
  return { name, phone, address: i.address?.trim().slice(0, 2000) || null, notes: i.notes?.trim().slice(0, 2000) || null, customer_type: i.customer_type === 'cash' ? 'cash' : 'credit' };
}

async function nextCode(db: Db): Promise<string> {
  const r = await db.one<{ n: number | null }>("SELECT COUNT(*) AS n FROM customers");
  for (let n = Number(r?.n ?? 0) + 1; ; n++) {
    const code = `C-${String(n).padStart(4, '0')}`;
    if (!(await db.one('SELECT id FROM customers WHERE code = ?', [code]))) return code;
  }
}

export async function createCustomer(db: Db, actor: User, input: CustomerInput, opts: { code?: string; source?: string; importBatchId?: number } = {}): Promise<number> {
  await requirePermission(db, actor, 'customers.create');
  const v = clean(input);
  const now = nowLocal();
  const code = opts.code ?? await nextCode(db);
  if (await db.one('SELECT id FROM customers WHERE code = ?', [code])) throw new BusinessError('duplicate', `Customer code ${code} is already used.`);
  const id = await insert(db, 'customers', { ...v, code, credit_limit: 0, is_active: 1, source: opts.source ?? 'live', import_batch_id: opts.importBatchId ?? null, created_by: actor.id, created_at: now, updated_at: now });
  await audit(db, actor.id, 'customer.created', 'customers', id, null, { ...v, code });
  return id;
}

export async function updateCustomer(db: Db, actor: User, id: number, input: CustomerInput): Promise<void> {
  await requirePermission(db, actor, 'customers.edit');
  const v = clean(input);
  const old = await db.one<Record<string, unknown>>('SELECT * FROM customers WHERE id = ?', [id]);
  if (!old) throw new BusinessError('not_found', 'Customer not found.');
  await update(db, 'customers', { ...v, updated_at: nowLocal() }, 'id = ?', [id]);
  await audit(db, actor.id, 'customer.updated', 'customers', id, old, v);
}

export interface CustomerRow { id: number; code: string; name: string; phone: string | null; address: string | null; customer_type: string; is_active: number; balance: number }

/** Balance = what the customer owes us (receivable minus advances). */
export async function listCustomers(db: Db, actor: User, f: { q?: string; owing?: boolean } = {}): Promise<CustomerRow[]> {
  await requirePermission(db, actor, 'customers.view');
  const where: string[] = [];
  const params: string[] = [];
  if (f.q?.trim()) {
    where.push('(c.name LIKE ? OR c.phone LIKE ? OR c.code LIKE ? OR c.address LIKE ?)');
    const q = `%${f.q.trim().slice(0, 100)}%`;
    params.push(q, q, q, q);
  }
  const rows = await db.all<Omit<CustomerRow, 'balance'> & { dr: string | null; cr: string | null }>(
    `SELECT c.id, c.code, c.name, c.phone, c.address, c.customer_type, c.is_active, b.dr, b.cr FROM customers c
       LEFT JOIN (SELECT l.party_id, SUM(l.debit) AS dr, SUM(l.credit) AS cr FROM journal_lines l WHERE l.party_type = 'customer' GROUP BY l.party_id) b ON b.party_id = c.id
      ${where.length ? `WHERE ${where.join(' AND ')}` : ''}`, params);
  const out = rows.map(({ dr, cr, ...r }) => ({ ...r, balance: fromPaisa(toPaisa(dr) - toPaisa(cr)) }));
  return out.filter((r) => !f.owing || r.balance > 0).sort((a, b) => b.balance - a.balance || a.name.localeCompare(b.name));
}

export async function getCustomer(db: Db, actor: User, id: number): Promise<CustomerRow | null> {
  await requirePermission(db, actor, 'customers.view');
  const c = await db.one<Omit<CustomerRow, 'balance'>>('SELECT id, code, name, phone, address, customer_type, is_active FROM customers WHERE id = ?', [id]);
  if (!c) return null;
  const b = await db.one<{ dr: string | null; cr: string | null }>("SELECT SUM(debit) AS dr, SUM(credit) AS cr FROM journal_lines WHERE party_type = 'customer' AND party_id = ?", [id]);
  return { ...c, balance: fromPaisa(toPaisa(b?.dr) - toPaisa(b?.cr)) };
}

export async function customerStatement(db: Db, actor: User, id: number) {
  await requirePermission(db, actor, 'customers.view');
  const lines = await db.all<{ entry_no: string; entry_date: string; memo: string; status: string; description: string | null; debit: string; credit: string }>(
    `SELECT e.entry_no, e.entry_date, e.memo, e.status, l.description, l.debit, l.credit FROM journal_lines l JOIN journal_entries e ON e.id = l.journal_entry_id
      WHERE l.party_type = 'customer' AND l.party_id = ? ORDER BY e.entry_date, e.id, l.id`, [id]);
  let run = 0;
  return lines.map((l) => {
    run += toPaisa(l.debit) - toPaisa(l.credit);
    return { entryNo: l.entry_no, date: String(l.entry_date).slice(0, 10), memo: l.description || l.memo, status: l.status, debit: Number(l.debit), credit: Number(l.credit), balance: fromPaisa(run) };
  });
}

// ───────── Opening balances (one-time import) ─────────

export const AR_COLUMNS = ['no', 'name', 'address', 'phone', 'balance'];
export interface ArRow { line: number; no: string; name: string; address: string; phone: string; balance: number }

export function checkReceivables(text: string): { rows: ArRow[]; errors: string[]; total: number } {
  const grid = parseCsv(text.replace(/^﻿/, '')).filter((r) => r.some((c) => c.trim() !== ''));
  const errors: string[] = [];
  const rows: ArRow[] = [];
  if (!grid.length) return { rows, errors: ['The file is empty.'], total: 0 };
  const head = grid[0].map((h) => h.trim().toLowerCase());
  const missing = AR_COLUMNS.filter((c) => !head.includes(c));
  if (missing.length) return { rows, errors: [`Missing columns: ${missing.join(', ')}.`], total: 0 };
  const col = (r: string[], c: string) => (r[head.indexOf(c)] ?? '').trim();
  const seen = new Map<string, number>();
  grid.slice(1).forEach((r, i) => {
    const line = i + 2;
    const name = col(r, 'name').replace(/\s+/g, ' ').slice(0, 150);
    const balance = Number(col(r, 'balance').replace(/,/g, '') || 'x');
    if (!name) errors.push(`Line ${line}: name is empty.`);
    if (!Number.isFinite(balance)) errors.push(`Line ${line}: balance is not a number.`);
    if (name && seen.has(name)) errors.push(`Line ${line}: "${name}" is already on line ${seen.get(name)}.`);
    if (name) seen.set(name, line);
    rows.push({ line, no: col(r, 'no').slice(0, 20), name, address: col(r, 'address').slice(0, 500), phone: col(r, 'phone').replace(/[^\d+]/g, '').slice(0, 30), balance: Number.isFinite(balance) ? balance : 0 });
  });
  if (!rows.length) errors.push('The file has no customers.');
  return { rows, errors, total: fromPaisa(rows.reduce((s, r) => s + toPaisa(r.balance), 0)) };
}

export async function stageReceivables(db: Db, actor: User, fileName: string, bytes: Uint8Array, date: string): Promise<number> {
  await requirePermission(db, actor, 'imports.upload');
  assertDate(date, 'balance date');
  if (!bytes.length) throw new BusinessError('required', 'Choose the file (.csv).');
  if (bytes.length > 5 * 1024 * 1024) throw new BusinessError('too_large', 'The file is larger than 5 MB.');
  if (!/\.csv$/i.test(fileName)) throw new BusinessError('bad_type', 'Upload the list as a .csv file.');
  const chk = checkReceivables(new TextDecoder('utf-8', { fatal: false }).decode(bytes));
  return db.tx(async (tx) => {
    const now = nowLocal();
    const id = await insert(tx, 'import_batches', {
      import_type: 'customer_opening', status: chk.errors.length ? 'error' : 'validated',
      column_map: JSON.stringify({ date, errors: chk.errors.slice(0, 200), total: chk.total }),
      total_rows: chk.rows.length, ok_rows: chk.rows.length, error_rows: chk.errors.length, duplicate_rows: 0, skipped_rows: 0,
      created_by: actor.id, created_at: now, updated_at: now,
    });
    await tx.run('INSERT INTO import_files (import_batch_id, original_name, stored_path, sha256, size_bytes, created_at, data) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [id, fileName.slice(0, 255), `db:import_files/${id}`, createHash('sha256').update(bytes).digest('hex'), bytes.length, now, Buffer.from(bytes) as any]);
    let n = 0;
    for (const r of chk.rows) {
      await insert(tx, 'import_rows', { import_batch_id: id, row_no: ++n, raw_values: JSON.stringify(r), mapped_values: null, row_hash: createHash('sha256').update(`ar|${r.name}`).digest('hex'), status: 'ok' });
    }
    await audit(tx, actor.id, 'import.staged', 'import_batches', id, null, { type: 'customer_opening', file: fileName, rows: chk.rows.length, errors: chk.errors.length });
    return id;
  });
}

export interface ArSummary { id: number; status: string; date: string; fileName: string; rows: Array<ArRow & { existing: number | null }>; errors: string[]; total: number; alreadyPosted: boolean }

export async function receivablesSummary(db: Db, id: number): Promise<ArSummary | null> {
  const b = await db.one<{ id: number; status: string; column_map: string; import_type: string }>('SELECT id, status, column_map, import_type FROM import_batches WHERE id = ?', [id]);
  if (!b || b.import_type !== 'customer_opening') return null;
  const meta = JSON.parse(b.column_map ?? '{}');
  const f = await db.one<{ original_name: string }>('SELECT original_name FROM import_files WHERE import_batch_id = ?', [id]);
  const have = new Map((await db.all<{ id: number; name: string }>('SELECT id, name FROM customers')).map((c) => [c.name, c.id] as const));
  const rows = (await db.all<{ raw_values: string }>('SELECT raw_values FROM import_rows WHERE import_batch_id = ? ORDER BY row_no', [id]))
    .map((r) => JSON.parse(r.raw_values) as ArRow).map((r) => ({ ...r, existing: have.get(r.name) ?? null }));
  const other = await db.one("SELECT id FROM import_batches WHERE import_type = 'customer_opening' AND status = 'posted' AND id <> ?", [id]);
  return { id: b.id, status: b.status, date: meta.date, fileName: f?.original_name ?? '', rows, errors: meta.errors ?? [], total: meta.total ?? 0, alreadyPosted: !!other };
}

/** Create the customers (or use existing ones by exact name) and post one entry: Dr Customer Receivables per customer, Cr Opening Balance Equity. */
export async function postReceivables(db: Db, actor: User, id: number): Promise<{ customers: number; created: number; total: number; entryId: number }> {
  await requirePermission(db, actor, 'imports.post');
  const s = await receivablesSummary(db, id);
  if (!s) throw new BusinessError('not_found', 'Import not found.');
  if (s.status === 'posted') throw new BusinessError('already_posted', 'This list has already been saved.');
  if (s.alreadyPosted) throw new BusinessError('already_posted', 'Customer opening balances have already been saved once.');
  if (s.status !== 'validated' || s.errors.length) throw new BusinessError('has_errors', 'The file has errors. Fix them and upload again.');
  return db.tx(async (tx) => {
    let created = 0;
    const lines: Array<{ account: string; debit?: number; credit?: number; partyType?: 'customer'; partyId?: number; description: string }> = [];
    for (const r of s.rows) {
      let cid = r.existing ?? (await tx.one<{ id: number }>('SELECT id FROM customers WHERE name = ?', [r.name]))?.id;
      if (!cid) {
        cid = await createCustomer(tx, actor, { name: r.name, phone: r.phone, address: r.address, customer_type: 'credit' }, { source: 'opening', importBatchId: id });
        created++;
      }
      if (r.balance > 0) lines.push({ account: ACC.customerAR, debit: r.balance, partyType: 'customer', partyId: cid, description: 'Opening balance' });
      else if (r.balance < 0) lines.push({ account: ACC.customerAdvance, credit: -r.balance, partyType: 'customer', partyId: cid, description: 'Opening balance (advance)' });
    }
    const net = fromPaisa(lines.reduce((a, l) => a + toPaisa(l.debit) - toPaisa(l.credit), 0));
    if (net > 0) lines.push({ account: ACC.openingEquity, credit: net, description: 'Customer opening balances' });
    else if (net < 0) lines.push({ account: ACC.openingEquity, debit: -net, description: 'Customer opening balances' });
    const entryId = lines.length >= 2 ? await postJournal(tx, {
      date: s.date, memo: `Customer balances as on ${s.date} (${s.fileName})`, sourceType: 'customer_opening', sourceId: id,
      userId: actor.id, source: 'opening', importBatchId: id, lines,
    }) : 0;
    const now = nowLocal();
    await update(tx, 'import_batches', { status: 'posted', posted_at: now, updated_at: now }, 'id = ?', [id]);
    await audit(tx, actor.id, 'import.posted', 'import_batches', id, null, { type: 'customer_opening', customers: s.rows.length, created, total: net });
    return { customers: s.rows.length, created, total: net, entryId };
  });
}
