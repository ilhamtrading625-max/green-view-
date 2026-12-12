// Owner dashboard figures, all read from the ledger and stock records (never typed in).
import type { Db } from '../db/types.ts';
import { ACC } from './catalog.ts';
import { balance } from './ledger.ts';
import { stockValue } from './inventory.ts';
import { fromPaisa, todayLocal, toPaisa } from './util.ts';

async function movement(db: Db, codes: string[], from: string, to: string): Promise<number> {
  const r = await db.one<{ dr: string | null; cr: string | null }>(
    `SELECT SUM(l.debit) AS dr, SUM(l.credit) AS cr FROM journal_lines l
       JOIN journal_entries e ON e.id = l.journal_entry_id JOIN accounts a ON a.id = l.account_id
      WHERE a.code IN (${codes.map(() => '?').join(',')}) AND e.entry_date BETWEEN ? AND ?`, [...codes, from, to]);
  return fromPaisa(toPaisa(r?.dr) - toPaisa(r?.cr));
}

function addDays(date: string, n: number): string {
  const d = new Date(date + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const SALES_CODES = [ACC.salesRetail, ACC.salesDistributor, ACC.salesReturns, ACC.discounts];

/** Net sales per day for the last `days` days (oldest first), from the ledger. */
export async function salesTrend(db: Db, days = 30, today = todayLocal()): Promise<Array<{ date: string; amount: number }>> {
  const from = addDays(today, -(days - 1));
  const rows = await db.all<{ d: string; dr: string | null; cr: string | null }>(
    `SELECT e.entry_date AS d, SUM(l.debit) AS dr, SUM(l.credit) AS cr FROM journal_lines l
       JOIN journal_entries e ON e.id = l.journal_entry_id JOIN accounts a ON a.id = l.account_id
      WHERE a.code IN (${SALES_CODES.map(() => '?').join(',')}) AND e.entry_date BETWEEN ? AND ?
      GROUP BY e.entry_date`, [...SALES_CODES, from, today]);
  const byDay = new Map(rows.map((r) => [String(r.d).slice(0, 10), fromPaisa(toPaisa(r.cr) - toPaisa(r.dr))]));
  return Array.from({ length: days }, (_, i) => {
    const date = addDays(from, i);
    return { date, amount: byDay.get(date) ?? 0 };
  });
}

/** Best-selling products this month by quantity (confirmed direct and distributor invoices). */
export async function topProducts(db: Db, limit = 3, today = todayLocal()): Promise<Array<{ name: string; qty: number }>> {
  const monthStart = today.slice(0, 8) + '01';
  const rows = await db.all<{ name: string; qty: string }>(
    `SELECT p.name, SUM(i.quantity) AS qty FROM sales_invoice_items i
       JOIN sales_invoices s ON s.id = i.sales_invoice_id JOIN products p ON p.id = i.product_id
      WHERE s.status = 'confirmed' AND s.invoice_date BETWEEN ? AND ?
      GROUP BY p.id, p.name ORDER BY SUM(i.quantity) DESC LIMIT ${Math.max(1, Math.min(20, Math.floor(limit)))}`,
    [monthStart, today]);
  return rows.map((r) => ({ name: r.name, qty: Number(r.qty) }));
}

/** Counts for the "Needs attention" list: low stock, batches near expiry, distributor orders waiting. */
export async function attention(db: Db, today = todayLocal()): Promise<{ lowStock: number; expiring: number; expiryDays: number; pendingOrders: number }> {
  const daysSetting = await db.one<{ value: string }>("SELECT value FROM settings WHERE key_name = 'expiry_alert_days'");
  const expiryDays = Math.max(1, Number(daysSetting?.value ?? 90) || 90);
  const low = await db.one<{ n: number }>(
    `SELECT COUNT(*) AS n FROM products p
      WHERE p.status = 'active' AND p.min_stock > 0 AND p.min_stock >
        (SELECT COALESCE(SUM(sb.quantity), 0) FROM stock_balances sb JOIN warehouses w ON w.id = sb.warehouse_id
          WHERE sb.product_id = p.id AND w.kind IN ('main','branch'))`);
  const exp = await db.one<{ n: number }>(
    `SELECT COUNT(DISTINCT b.id) AS n FROM batches b JOIN stock_balances sb ON sb.batch_id = b.id JOIN warehouses w ON w.id = sb.warehouse_id
      WHERE sb.quantity > 0 AND w.kind IN ('main','branch','transit') AND b.expiry_date IS NOT NULL AND b.expiry_date <= ?`,
    [addDays(today, expiryDays)]);
  const orders = await db.one<{ n: number }>("SELECT COUNT(*) AS n FROM distributor_orders WHERE status = 'submitted'");
  return { lowStock: Number(low?.n ?? 0), expiring: Number(exp?.n ?? 0), expiryDays, pendingOrders: Number(orders?.n ?? 0) };
}

export async function dashboardFigures(db: Db) {
  const today = todayLocal();
  const monthStart = today.slice(0, 8) + '01';
  const expenseCodes = (await db.all<{ code: string }>("SELECT code FROM accounts WHERE type = 'expense' AND is_group = 0 AND code >= '6000'")).map((r) => r.code);
  const salesMonth = -(await movement(db, SALES_CODES, monthStart, today));
  const cogsMonth = await movement(db, [ACC.cogs], monthStart, today);
  return {
    stockValue: await stockValue(db),
    cashBank: (await balance(db, ACC.cash)) + (await balance(db, ACC.bank)),
    customerReceivable: await balance(db, ACC.customerAR),
    distributorNet: await balance(db, ACC.distributorAR),
    supplierPayable: -(await balance(db, ACC.supplierAP)),
    salesMonth,
    expensesMonth: expenseCodes.length ? await movement(db, expenseCodes, monthStart, today) : 0,
    grossProfitMonth: salesMonth - cogsMonth,
  };
}
