// Cash book import: the opening cash balance plus later cash receipts and payments, from a .csv file.
// Each row books one entry against Cash in Hand: "in" = Dr Cash / Cr account, "out" = Dr account / Cr Cash.
import { createHash } from 'node:crypto';
import type { Db } from '../db/types.ts';
import { insert, update } from '../db/types.ts';
import { audit } from './audit.ts';
import { requirePermission, type User } from './auth.ts';
import { ACC, CHART_OF_ACCOUNTS } from './catalog.ts';
import { createCustomer } from './customers.ts';
import { postJournal } from './ledger.ts';
import { parseCsv } from './supplier-import.ts';
import { BusinessError, fromPaisa, nowLocal, toPaisa } from './util.ts';

export const CASH_COLUMNS = ['date', 'type', 'kind', 'name', 'account', 'amount'];
export const CASH_KINDS = ['opening', 'customer', 'cash_sale', 'expense', 'staff', 'owner', 'other'] as const;
export interface CashRow { line: number; date: string; type: 'in' | 'out'; kind: string; name: string; account: string; amount: number; note: string; ref: string }
export interface CashCheck { rows: CashRow[]; errors: string[]; opening: number; totalIn: number; totalOut: number; closing: number; from: string; to: string }

const POSTABLE = new Map(CHART_OF_ACCOUNTS.filter((a) => !a.group).map((a) => [a.code, a] as const));

export function checkCashBook(text: string): CashCheck {
  const grid = parseCsv(text.replace(/^\uFEFF/, '')).filter((r) => r.some((c) => c.trim() !== ''));
  const errors: string[] = [];
  const rows: CashRow[] = [];
  const empty = { rows, errors, opening: 0, totalIn: 0, totalOut: 0, closing: 0, from: '', to: '' };
  if (!grid.length) return { ...empty, errors: ['The file is empty.'] };
  const head = grid[0].map((h) => h.trim().toLowerCase());
  const missing = CASH_COLUMNS.filter((c) => !head.includes(c));
  if (missing.length) return { ...empty, errors: [`Missing columns: ${missing.join(', ')}.`] };
  const col = (r: string[], c: string) => (head.includes(c) ? (r[head.indexOf(c)] ?? '') : '').trim();
  grid.slice(1).forEach((r, i) => {
    const line = i + 2;
    const date = col(r, 'date');
    const type = col(r, 'type').toLowerCase();
    const kind = col(r, 'kind').toLowerCase();
    const name = col(r, 'name').replace(/\s+/g, ' ').slice(0, 150);
    const account = col(r, 'account');
    const amount = Number(col(r, 'amount').replace(/,/g, '') || 'x');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) errors.push(`Line ${line}: date must look like 2026-11-19.`);
    if (type !== 'in' && type !== 'out') errors.push(`Line ${line}: type must be "in" or "out".`);
    if (!(CASH_KINDS as readonly string[]).includes(kind)) errors.push(`Line ${line}: unknown kind "${kind}".`);
    const acc = POSTABLE.get(account);
    if (!acc || account === ACC.cash) errors.push(`Line ${line}: account "${account}" cannot be used.`);
    if (kind === 'customer' && account !== ACC.customerAR) errors.push(`Line ${line}: a customer line must use account ${ACC.customerAR}.`);
    if (kind === 'customer' && !name) errors.push(`Line ${line}: customer name is empty.`);
    if (kind === 'opening' && (type !== 'in' || account !== ACC.openingEquity)) errors.push(`Line ${line}: the opening line must be "in" with account ${ACC.openingEquity}.`);
    if (!Number.isFinite(amount) || amount <= 0) errors.push(`Line ${line}: amount must be more than 0.`);
    rows.push({ line, date, type: type === 'out' ? 'out' : 'in', kind, name, account, amount: Number.isFinite(amount) ? amount : 0, note: col(r, 'note').slice(0, 250), ref: col(r, 'ref').slice(0, 40) });
  });
  if (!rows.length) errors.push('The file has no lines.');
  if (rows.filter((r) => r.kind === 'opening').length > 1) errors.push('Only one opening line is allowed.');
  const sum = (f: (r: CashRow) => boolean) => fromPaisa(rows.filter(f).reduce((s, r) => s + toPaisa(r.amount), 0));
  const opening = sum((r) => r.kind === 'opening');
  const totalIn = sum((r) => r.type === 'in' && r.kind !== 'opening');
  const totalOut = sum((r) => r.type === 'out');
  const dates = rows.map((r) => r.date).filter(Boolean).sort();
  return { rows, errors, opening, totalIn, totalOut, closing: fromPaisa(toPaisa(opening) + toPaisa(totalIn) - toPaisa(totalOut)), from: dates[0] ?? '', to: dates.at(-1) ?? '' };
}

export async function stageCashBook(db: Db, actor: User, fileName: string, bytes: Uint8Array): Promise<number> {
  await requirePermission(db, actor, 'imports.upload');
  if (!bytes.length) throw new BusinessError('required', 'Choose the file (.csv).');
  if (bytes.length > 10 * 1024 * 1024) throw new BusinessError('too_large', 'The file is larger than 10 MB.');
  if (!/\.csv$/i.test(fileName)) throw new BusinessError('bad_type', 'Upload the cash book as a .csv file.');
  const chk = checkCashBook(new TextDecoder('utf-8', { fatal: false }).decode(bytes));
  return db.tx(async (tx) => {
    const now = nowLocal();
    const id = await insert(tx, 'import_batches', {
      import_type: 'cash_book', status: chk.errors.length ? 'error' : 'validated',
      column_map: JSON.stringify({ errors: chk.errors.slice(0, 200), opening: chk.opening, totalIn: chk.totalIn, totalOut: chk.totalOut, closing: chk.closing, from: chk.from, to: chk.to }),
      total_rows: chk.rows.length, ok_rows: chk.rows.length, error_rows: chk.errors.length, duplicate_rows: 0, skipped_rows: 0,
      created_by: actor.id, created_at: now, updated_at: now,
    });
    await tx.run('INSERT INTO import_files (import_batch_id, original_name, stored_path, sha256, size_bytes, created_at, data) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [id, fileName.slice(0, 255), `db:import_files/${id}`, createHash('sha256').update(bytes).digest('hex'), bytes.length, now, Buffer.from(bytes) as any]);
    let n = 0;
    for (const r of chk.rows) {
      await insert(tx, 'import_rows', { import_batch_id: id, row_no: ++n, raw_values: JSON.stringify(r), mapped_values: null, row_hash: createHash('sha256').update(`cash|${r.line}|${r.date}|${r.amount}`).digest('hex'), status: 'ok' });
    }
    await audit(tx, actor.id, 'import.staged', 'import_batches', id, null, { type: 'cash_book', file: fileName, rows: chk.rows.length, errors: chk.errors.length });
    return id;
  });
}

export interface CashGroup { kind: string; account: string; accountName: string; type: 'in' | 'out'; count: number; total: number }
export interface CashSummary {
  id: number; status: string; fileName: string; errors: string[]; opening: number; totalIn: number; totalOut: number; closing: number; from: string; to: string;
  count: number; groups: CashGroup[]; newCustomers: string[]; rows: CashRow[]; alreadyPosted: boolean;
}

export async function cashBookSummary(db: Db, id: number): Promise<CashSummary | null> {
  const b = await db.one<{ id: number; status: string; column_map: string; import_type: string }>('SELECT id, status, column_map, import_type FROM import_batches WHERE id = ?', [id]);
  if (!b || b.import_type !== 'cash_book') return null;
  const meta = JSON.parse(b.column_map ?? '{}');
  const f = await db.one<{ original_name: string }>('SELECT original_name FROM import_files WHERE import_batch_id = ?', [id]);
  const rows = (await db.all<{ raw_values: string }>('SELECT raw_values FROM import_rows WHERE import_batch_id = ? ORDER BY row_no', [id])).map((r) => JSON.parse(r.raw_values) as CashRow);
  const have = new Set((await db.all<{ name: string }>('SELECT name FROM customers')).map((c) => c.name));
  const g = new Map<string, CashGroup>();
  for (const r of rows) {
    const k = `${r.kind}|${r.account}|${r.type}`;
    const cur = g.get(k) ?? { kind: r.kind, account: r.account, accountName: POSTABLE.get(r.account)?.name ?? r.account, type: r.type, count: 0, total: 0 };
    cur.count++; cur.total = fromPaisa(toPaisa(cur.total) + toPaisa(r.amount));
    g.set(k, cur);
  }
  const newCustomers = [...new Set(rows.filter((r) => r.kind === 'customer' && !have.has(r.name)).map((r) => r.name))];
  const other = await db.one("SELECT id FROM import_batches WHERE import_type = 'cash_book' AND status = 'posted' AND id <> ?", [id]);
  return {
    id: b.id, status: b.status, fileName: f?.original_name ?? '', errors: meta.errors ?? [], opening: meta.opening ?? 0, totalIn: meta.totalIn ?? 0, totalOut: meta.totalOut ?? 0,
    closing: meta.closing ?? 0, from: meta.from ?? '', to: meta.to ?? '', count: rows.length, groups: [...g.values()].sort((a, b2) => b2.total - a.total), newCustomers, rows, alreadyPosted: !!other,
  };
}

/** Book every line as its own entry against Cash in Hand. Customers are matched by exact name; missing ones are created. Allowed once. */
export async function postCashBook(db: Db, actor: User, id: number): Promise<{ entries: number; created: number; closing: number }> {
  await requirePermission(db, actor, 'imports.post');
  const s = await cashBookSummary(db, id);
  if (!s) throw new BusinessError('not_found', 'Import not found.');
  if (s.status === 'posted') throw new BusinessError('already_posted', 'This cash book has already been saved.');
  if (s.alreadyPosted) throw new BusinessError('already_posted', 'A cash book has already been saved once.');
  if (s.status !== 'validated' || s.errors.length) throw new BusinessError('has_errors', 'The file has errors. Fix them and upload again.');
  return db.tx(async (tx) => {
    let created = 0;
    let entries = 0;
    const ids = new Map<string, number>();
    for (const r of s.rows) {
      let partyId: number | null = null;
      if (r.kind === 'customer') {
        partyId = ids.get(r.name) ?? (await tx.one<{ id: number }>('SELECT id FROM customers WHERE name = ?', [r.name]))?.id ?? null;
        if (!partyId) {
          partyId = await createCustomer(tx, actor, { name: r.name, customer_type: 'credit' }, { source: 'opening', importBatchId: id });
          created++;
        }
        ids.set(r.name, partyId);
      }
      const what = r.kind === 'opening' ? 'Opening cash balance' : [r.name, r.note].filter(Boolean).join(' · ');
      const party = partyId ? { partyType: 'customer' as const, partyId } : {};
      const cash = { account: ACC.cash, description: what };
      const other = { account: r.account, description: what, ...party };
      await postJournal(tx, {
        date: r.date, memo: r.kind === 'opening' ? `Opening cash balance (${s.fileName})` : `Cash book ${r.ref}`.trim(),
        sourceType: 'cash_book', sourceId: id, userId: actor.id, source: r.kind === 'opening' ? 'opening' : 'historical', importBatchId: id,
        lines: r.type === 'in' ? [{ ...cash, debit: r.amount }, { ...other, credit: r.amount }] : [{ ...other, debit: r.amount }, { ...cash, credit: r.amount }],
      });
      entries++;
    }
    const now = nowLocal();
    await update(tx, 'import_batches', { status: 'posted', posted_at: now, updated_at: now }, 'id = ?', [id]);
    await audit(tx, actor.id, 'import.posted', 'import_batches', id, null, { type: 'cash_book', entries, created, closing: s.closing });
    return { entries, created, closing: s.closing };
  });
}
