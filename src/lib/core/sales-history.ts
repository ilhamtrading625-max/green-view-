// Sales from the old system (before this ERP): a product-wise summary for reports only.
// It does not touch the books — those sales are already inside the opening balances.
import { createHash } from 'node:crypto';
import type { Db } from '../db/types.ts';
import { insert, update } from '../db/types.ts';
import { audit } from './audit.ts';
import { requirePermission, type User } from './auth.ts';
import { parseCsv } from './supplier-import.ts';
import { BusinessError, fromPaisa, nowLocal, toPaisa } from './util.ts';

export interface HistoryRow { name: string; units: number; sales: number }
export interface HistoryCheck { period: string; rows: HistoryRow[]; units: number; total: number; errors: string[] }

const num = (s: string) => Number(String(s ?? '').replace(/[,\s%]/g, '') || 'x');
const SKIP = /^(⭐|top\s*10|total|مجموع|درمیانی|medium|کم فروخت|low)/i;

export function checkSalesHistory(text: string): HistoryCheck {
  const grid = parseCsv(text.replace(/^\uFEFF/, '')).filter((r) => r.some((c) => c.trim() !== ''));
  const errors: string[] = [];
  const rows: HistoryRow[] = [];
  const hi = grid.findIndex((r) => /product/i.test(r[0] ?? '') && r.some((c) => /sales|فروخت/i.test(c)));
  if (hi < 0) return { period: '', rows, units: 0, total: 0, errors: ['Could not find the header row (Product, Units, Sales).'] };
  const head = grid[hi].map((h) => h.toLowerCase());
  const ci = (re: RegExp) => head.findIndex((h) => re.test(h));
  const cUnits = ci(/units|تعداد/);
  const cSales = ci(/^sales|sales afn|فروخت/);
  if (cUnits < 0 || cSales < 0) return { period: '', rows, units: 0, total: 0, errors: ['Units or Sales column is missing.'] };
  const period = hi > 0 ? (grid[0][0] ?? '').split(':').slice(1).join(':').trim() : '';
  let fileTotal: number | null = null;
  grid.slice(hi + 1).forEach((r, i) => {
    const name = (r[0] ?? '').trim().replace(/\s+/g, ' ').slice(0, 200);
    if (!name) return;
    if (/^(total|مجموع)/i.test(name)) { fileTotal = num(r[cSales]); return; }
    if (SKIP.test(name) || /\(.*(100,000|under).*\)/i.test(name)) return;
    const units = num(r[cUnits]);
    const sales = num(r[cSales]);
    if (!Number.isFinite(units) || !Number.isFinite(sales)) { errors.push(`Line ${hi + i + 2}: numbers for "${name}" are not readable.`); return; }
    rows.push({ name, units, sales });
  });
  if (!rows.length) errors.push('The file has no products.');
  const total = fromPaisa(rows.reduce((s, r) => s + toPaisa(r.sales), 0));
  if (fileTotal !== null && Number.isFinite(fileTotal) && Math.abs(fileTotal - total) > 1) errors.push(`Products add up to ${total}, but the file total says ${fileTotal}.`);
  return { period, rows: rows.sort((a, b) => b.sales - a.sales), units: rows.reduce((s, r) => s + r.units, 0), total, errors };
}

/** Save (or replace) the old-system sales summary. */
export async function saveSalesHistory(db: Db, actor: User, fileName: string, bytes: Uint8Array): Promise<HistoryCheck> {
  await requirePermission(db, actor, 'imports.upload');
  if (!bytes.length) throw new BusinessError('required', 'Choose the file (.csv).');
  if (!/\.csv$/i.test(fileName)) throw new BusinessError('bad_type', 'Upload the sales summary as a .csv file.');
  const chk = checkSalesHistory(new TextDecoder('utf-8', { fatal: false }).decode(bytes));
  if (chk.errors.length) throw new BusinessError('has_errors', chk.errors.slice(0, 5).join(' '));
  await db.tx(async (tx) => {
    const now = nowLocal();
    await tx.run("UPDATE import_batches SET status = 'replaced', updated_at = ? WHERE import_type = 'sales_history' AND status = 'posted'", [now]);
    const id = await insert(tx, 'import_batches', {
      import_type: 'sales_history', status: 'posted', column_map: JSON.stringify({ period: chk.period, total: chk.total, units: chk.units, file: fileName.slice(0, 200) }),
      total_rows: chk.rows.length, ok_rows: chk.rows.length, error_rows: 0, duplicate_rows: 0, skipped_rows: 0, posted_at: now,
      created_by: actor.id, created_at: now, updated_at: now,
    });
    await tx.run('INSERT INTO import_files (import_batch_id, original_name, stored_path, sha256, size_bytes, created_at, data) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [id, fileName.slice(0, 255), `db:import_files/${id}`, createHash('sha256').update(bytes).digest('hex'), bytes.length, now, Buffer.from(bytes) as any]);
    let n = 0;
    for (const r of chk.rows) await insert(tx, 'import_rows', { import_batch_id: id, row_no: ++n, raw_values: JSON.stringify(r), mapped_values: null, row_hash: null, status: 'ok' });
    await update(tx, 'import_batches', { updated_at: now }, 'id = ?', [id]);
    await audit(tx, actor.id, 'import.posted', 'import_batches', id, null, { type: 'sales_history', products: chk.rows.length, total: chk.total });
  });
  return chk;
}

export async function salesHistory(db: Db): Promise<{ period: string; total: number; units: number; rows: HistoryRow[] } | null> {
  const b = await db.one<{ id: number; column_map: string }>("SELECT id, column_map FROM import_batches WHERE import_type = 'sales_history' AND status = 'posted' ORDER BY id DESC LIMIT 1");
  if (!b) return null;
  const meta = JSON.parse(b.column_map ?? '{}');
  const rows = (await db.all<{ raw_values: string }>('SELECT raw_values FROM import_rows WHERE import_batch_id = ? ORDER BY row_no', [b.id])).map((r) => JSON.parse(r.raw_values) as HistoryRow);
  return { period: meta.period ?? '', total: Number(meta.total ?? 0), units: Number(meta.units ?? 0), rows };
}
