// Sales from the old system (before this ERP): a product-wise summary for reports only.
// It does not touch the books — those sales are already inside the opening balances.
import { createHash } from 'node:crypto';
import type { Db } from '../db/types.ts';
import { insert, update } from '../db/types.ts';
import { audit } from './audit.ts';
import { requirePermission, type User } from './auth.ts';
import { parseCsv } from './supplier-import.ts';
import { BusinessError, fromPaisa, nowLocal, toPaisa } from './util.ts';

export interface HistoryRow { name: string; units: number; sales: number; product?: string }
export interface HistoryCheck { period: string; months: number | null; rows: HistoryRow[]; units: number; total: number; errors: string[] }

const MONTHS = ['hamal', 'sawr', 'jawza', 'saratan', 'asad', 'sunbula', 'mizan', 'aqrab', 'qaws', 'jadi', 'dalw', 'hut'];
/** Length of a period like "3 Jadi 1402 – 3 Jadi 1405" in months (solar months, about 30 days each). */
export function periodMonths(period: string): number | null {
  const m = [...period.toLowerCase().matchAll(/(\d{1,2})\s+([a-z]+)\s+(\d{4})/g)];
  if (m.length < 2) return null;
  const at = (x: RegExpMatchArray) => { const mi = MONTHS.indexOf(x[2]); return mi < 0 ? null : Number(x[3]) * 12 + mi + (Number(x[1]) - 1) / 30; };
  const a = at(m[0]); const b = at(m[1]);
  return a === null || b === null || b <= a ? null : Math.round((b - a) * 10) / 10;
}

const num = (s: string) => Number(String(s ?? '').replace(/[,\s%]/g, '') || 'x');
const SKIP = /^(⭐|top\s*10|total|مجموع|درمیانی|medium|کم فروخت|low)/i;

export function checkSalesHistory(text: string): HistoryCheck {
  const grid = parseCsv(text.replace(/^\uFEFF/, '')).filter((r) => r.some((c) => c.trim() !== ''));
  const errors: string[] = [];
  const rows: HistoryRow[] = [];
  const hi = grid.findIndex((r) => /product/i.test(r[0] ?? '') && r.some((c) => /sales|فروخت/i.test(c)));
  if (hi < 0) return { period: '', months: null, rows, units: 0, total: 0, errors: ['Could not find the header row (Product, Units, Sales).'] };
  const head = grid[hi].map((h) => h.toLowerCase());
  const ci = (re: RegExp) => head.findIndex((h) => re.test(h));
  const cUnits = ci(/units|تعداد/);
  const cSales = ci(/^sales|sales afn|فروخت/);
  const cProd = ci(/system product/);
  if (cUnits < 0 || cSales < 0) return { period: '', months: null, rows, units: 0, total: 0, errors: ['Units or Sales column is missing.'] };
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
    const product = cProd >= 0 ? (r[cProd] ?? '').trim().slice(0, 200) : '';
    rows.push(product ? { name, units, sales, product } : { name, units, sales });
  });
  if (!rows.length) errors.push('The file has no products.');
  const total = fromPaisa(rows.reduce((s, r) => s + toPaisa(r.sales), 0));
  if (fileTotal !== null && Number.isFinite(fileTotal) && Math.abs(fileTotal - total) > 1) errors.push(`Products add up to ${total}, but the file total says ${fileTotal}.`);
  return { period, months: periodMonths(period), rows: rows.sort((a, b) => b.sales - a.sales), units: rows.reduce((s, r) => s + r.units, 0), total, errors };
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
    // A new upload for the same period replaces the earlier one; other periods stay.
    const old = await tx.all<{ id: number; column_map: string }>("SELECT id, column_map FROM import_batches WHERE import_type = 'sales_history' AND status = 'posted'");
    for (const o of old) if ((JSON.parse(o.column_map ?? '{}').period ?? '') === chk.period) await tx.run("UPDATE import_batches SET status = 'replaced', updated_at = ? WHERE id = ?", [now, o.id]);
    const id = await insert(tx, 'import_batches', {
      import_type: 'sales_history', status: 'posted', column_map: JSON.stringify({ period: chk.period, months: chk.months, total: chk.total, units: chk.units, file: fileName.slice(0, 200) }),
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

export interface HistoryPeriod { id: number; period: string; months: number | null; total: number; units: number }

export async function salesHistoryPeriods(db: Db): Promise<HistoryPeriod[]> {
  const rows = await db.all<{ id: number; column_map: string }>("SELECT id, column_map FROM import_batches WHERE import_type = 'sales_history' AND status = 'posted' ORDER BY id");
  return rows.map((r) => { const m = JSON.parse(r.column_map ?? '{}'); return { id: r.id, period: m.period ?? '', months: m.months ?? periodMonths(m.period ?? ''), total: Number(m.total ?? 0), units: Number(m.units ?? 0) }; })
    .sort((a, b) => (b.months ?? 0) - (a.months ?? 0));
}

/** One saved period (the longest when no id is given). */
export async function salesHistory(db: Db, id?: number): Promise<(HistoryPeriod & { rows: HistoryRow[] }) | null> {
  const all = await salesHistoryPeriods(db);
  const p = (id ? all.find((x) => x.id === id) : null) ?? all[0];
  if (!p) return null;
  const rows = (await db.all<{ raw_values: string }>('SELECT raw_values FROM import_rows WHERE import_batch_id = ? ORDER BY row_no', [p.id])).map((r) => JSON.parse(r.raw_values) as HistoryRow);
  return { ...p, rows };
}

export interface ReorderRow { productId: number; name: string; stock: number; perMonth: number; monthsLeft: number | null; order: number }

/**
 * When to order from Biocos: average monthly sale from the shortest saved period that is linked to products
 * (the most recent picture), stock in hand now, months the stock will last, and pieces to order to cover `cover` months.
 */
export async function reorderPlan(db: Db, cover = 3): Promise<{ basis: HistoryPeriod; rows: ReorderRow[] } | null> {
  const periods = (await salesHistoryPeriods(db)).filter((p) => p.months && p.months > 0).sort((a, b) => (a.months ?? 0) - (b.months ?? 0));
  for (const p of periods) {
    const h = await salesHistory(db, p.id);
    if (!h || !h.rows.some((r) => r.product)) continue;
    const prods = await db.all<{ id: number; name: string; q: string | null }>(`SELECT p.id, p.name, (SELECT SUM(sb.quantity) FROM stock_balances sb WHERE sb.product_id = p.id) AS q FROM products p WHERE p.status = 'active'`);
    const byName = new Map(prods.map((x) => [x.name.trim().toUpperCase(), x] as const));
    const rows: ReorderRow[] = [];
    for (const r of h.rows) {
      const pr = r.product ? byName.get(r.product.trim().toUpperCase()) : undefined;
      if (!pr) continue;
      const perMonth = Math.round((r.units / (p.months as number)) * 10) / 10;
      const stock = Number(pr.q ?? 0);
      const monthsLeft = perMonth > 0 ? Math.round((stock / perMonth) * 10) / 10 : null;
      rows.push({ productId: pr.id, name: pr.name, stock, perMonth, monthsLeft, order: Math.max(0, Math.ceil(perMonth * cover - stock)) });
    }
    rows.sort((a, b) => (a.monthsLeft ?? 999) - (b.monthsLeft ?? 999));
    return { basis: p, rows };
  }
  return null;
}
