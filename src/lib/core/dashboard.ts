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

// ───────── Details behind each dashboard tile ─────────

export interface LedgerLine { date: string; entryNo: string; memo: string; account: string; debit: number; credit: number; balance: number; reversed: boolean }

/** Every posted line on the given accounts (oldest first) with a running balance (debit − credit). */
export async function accountLines(db: Db, codes: string[], from?: string, to?: string): Promise<LedgerLine[]> {
  const where = [`a.code IN (${codes.map(() => '?').join(',')})`];
  const params: string[] = [...codes];
  if (from) { where.push('e.entry_date >= ?'); params.push(from); }
  if (to) { where.push('e.entry_date <= ?'); params.push(to); }
  const rows = await db.all<{ d: string; no: string; memo: string; descr: string | null; acc: string; dr: string; cr: string; status: string }>(
    `SELECT e.entry_date AS d, e.entry_no AS no, e.memo, l.description AS descr, a.name AS acc, l.debit AS dr, l.credit AS cr, e.status
       FROM journal_lines l JOIN journal_entries e ON e.id = l.journal_entry_id JOIN accounts a ON a.id = l.account_id
      WHERE ${where.join(' AND ')} ORDER BY e.entry_date, e.id, l.id`, params);
  let run = 0;
  return rows.map((r) => {
    run += toPaisa(r.dr) - toPaisa(r.cr);
    return { date: String(r.d).slice(0, 10), entryNo: r.no, memo: r.descr || r.memo, account: r.acc, debit: Number(r.dr), credit: Number(r.cr), balance: fromPaisa(run), reversed: r.status === 'reversed' };
  });
}

/** Stock by product: pieces and value at cost in the main, branch and transit stores. */
export async function stockByProduct(db: Db): Promise<Array<{ id: number; name: string; sku: string; qty: number; value: number; imageId: number | null; minStock: number }>> {
  const rows = await db.all<{ id: number; name: string; sku: string; q: string | null; v: string | null; img: number | null; ms: string | null }>(
    `SELECT p.id, p.name, p.sku, p.min_stock AS ms, SUM(sb.quantity) AS q, SUM(sb.quantity * b.unit_cost) AS v,
            (SELECT MAX(i.id) FROM product_images i WHERE i.product_id = p.id AND i.is_primary = 1) AS img
       FROM stock_balances sb JOIN batches b ON b.id = sb.batch_id JOIN warehouses w ON w.id = sb.warehouse_id JOIN products p ON p.id = sb.product_id
      WHERE w.kind IN ('main','branch','transit') GROUP BY p.id, p.name, p.sku, p.min_stock`);
  return rows.map((r) => ({ id: r.id, name: r.name, sku: r.sku, qty: Number(r.q ?? 0), value: Math.round(Number(r.v ?? 0) * 100) / 100, imageId: r.img ? Number(r.img) : null, minStock: Number(r.ms ?? 0) }))
    .filter((r) => r.qty !== 0).sort((a, b) => b.value - a.value || a.name.localeCompare(b.name));
}

/** Each distributor's balance: positive = owes us, negative = advance held by us. */
export async function distributorBalances(db: Db): Promise<Array<{ id: number; name: string; phone: string | null; balance: number }>> {
  const rows = await db.all<{ id: number; name: string; business_name: string | null; phone: string | null; dr: string | null; cr: string | null }>(
    `SELECT d.id, d.name, d.business_name, d.phone, b.dr, b.cr FROM distributors d
       LEFT JOIN (SELECT party_id, SUM(debit) AS dr, SUM(credit) AS cr FROM journal_lines WHERE party_type = 'distributor' GROUP BY party_id) b ON b.party_id = d.id`);
  return rows.map((r) => ({ id: r.id, name: r.business_name || r.name, phone: r.phone, balance: fromPaisa(toPaisa(r.dr) - toPaisa(r.cr)) }))
    .sort((a, b) => b.balance - a.balance);
}

/** Sales, cost of goods and gross profit for each of the last `months` months (newest first). */
export async function profitByMonth(db: Db, months = 6, today = todayLocal()) {
  const out: Array<{ month: string; sales: number; cogs: number; gross: number }> = [];
  for (let i = 0; i < months; i++) {
    const d = new Date(today.slice(0, 8) + '01T00:00:00Z');
    d.setUTCMonth(d.getUTCMonth() - i);
    const start = d.toISOString().slice(0, 10);
    const endD = new Date(d); endD.setUTCMonth(endD.getUTCMonth() + 1); endD.setUTCDate(0);
    const end = i === 0 ? today : endD.toISOString().slice(0, 10);
    const sales = -(await movement(db, SALES_CODES, start, end));
    const cogs = await movement(db, [ACC.cogs], start, end);
    out.push({ month: start.slice(0, 7), sales, cogs, gross: fromPaisa(toPaisa(sales) - toPaisa(cogs)) });
  }
  return out;
}

/** Expense totals by account for a period, biggest first. */
export async function expensesByAccount(db: Db, from: string, to: string): Promise<Array<{ code: string; name: string; amount: number }>> {
  const rows = await db.all<{ code: string; name: string; dr: string | null; cr: string | null }>(
    `SELECT a.code, a.name, SUM(l.debit) AS dr, SUM(l.credit) AS cr FROM journal_lines l
       JOIN journal_entries e ON e.id = l.journal_entry_id JOIN accounts a ON a.id = l.account_id
      WHERE a.type = 'expense' AND a.is_group = 0 AND a.code >= '6000' AND e.entry_date BETWEEN ? AND ?
      GROUP BY a.code, a.name`, [from, to]);
  return rows.map((r) => ({ code: r.code, name: r.name, amount: fromPaisa(toPaisa(r.dr) - toPaisa(r.cr)) })).filter((r) => r.amount !== 0).sort((a, b) => b.amount - a.amount);
}

export async function expenseCodes(db: Db): Promise<string[]> {
  return (await db.all<{ code: string }>("SELECT code FROM accounts WHERE type = 'expense' AND is_group = 0 AND code >= '6000'")).map((r) => r.code);
}

/** Stock level label: below the product's minimum (or 300 pcs if none set) is Low; under 2,000 is OK; more is Good. */
export function stockLevel(qty: number, minStock: number): 'low' | 'ok' | 'good' {
  const low = minStock > 0 ? minStock : 300;
  return qty < low ? 'low' : qty < 2000 ? 'ok' : 'good';
}

// ───────── Business summary: how this month compares, and where the business stands ─────────

export interface PeriodFigures { sales: number; cogs: number; gross: number; expenses: number; net: number; collected: number; drawings: number }

async function periodFigures(db: Db, from: string, to: string, expenseCodeList: string[]): Promise<PeriodFigures> {
  const sales = 0 - (await movement(db, SALES_CODES, from, to)) || 0;
  const cogs = await movement(db, [ACC.cogs], from, to);
  const expenses = expenseCodeList.length ? await movement(db, expenseCodeList, from, to) : 0;
  const gross = fromPaisa(toPaisa(sales) - toPaisa(cogs));
  // Money received from customers on account (credit side of receivables, live entries only — not the opening balances).
  const c = await db.one<{ cr: string | null }>(`SELECT SUM(l.credit) AS cr FROM journal_lines l JOIN journal_entries e ON e.id = l.journal_entry_id
    JOIN accounts a ON a.id = l.account_id WHERE a.code = ? AND e.entry_date BETWEEN ? AND ? AND e.source <> 'opening'`, [ACC.customerAR, from, to]);
  const drawings = await movement(db, [ACC.ownerDrawings], from, to);
  return { sales, cogs, gross, expenses, net: fromPaisa(toPaisa(gross) - toPaisa(expenses)), collected: fromPaisa(toPaisa(c?.cr)), drawings };
}

function monthRange(today: string, back: number): [string, string] {
  const d = new Date(today.slice(0, 8) + '01T00:00:00Z');
  d.setUTCMonth(d.getUTCMonth() - back);
  const start = d.toISOString().slice(0, 10);
  if (back === 0) return [start, today];
  const end = new Date(d); end.setUTCMonth(end.getUTCMonth() + 1); end.setUTCDate(0);
  return [start, end.toISOString().slice(0, 10)];
}

export async function businessSummary(db: Db, biocosToday: number | null, today = todayLocal()) {
  const codes = await expenseCodes(db);
  const [m0, m0e] = monthRange(today, 0);
  const [m1, m1e] = monthRange(today, 1);
  // Last month up to the same day, so a half month is compared with a half month.
  const sameDay = (() => { const day = Number(today.slice(8, 10)); const last = Number(m1e.slice(8, 10)); return `${m1.slice(0, 8)}${String(Math.min(day, last)).padStart(2, '0')}`; })();
  const thisMonth = await periodFigures(db, m0, m0e, codes);
  const lastMonth = await periodFigures(db, m1, m1e, codes);
  const lastToDate = await periodFigures(db, m1, sameDay, codes);
  const months: Array<{ month: string } & PeriodFigures> = [];
  for (let i = 0; i < 6; i++) { const [a, b] = monthRange(today, i); months.push({ month: a.slice(0, 7), ...(await periodFigures(db, a, b, codes)) }); }
  const cash = (await balance(db, ACC.cash)) + (await balance(db, ACC.bank));
  const stock = await stockValue(db);
  const customers = await balance(db, ACC.customerAR);
  const distributors = await balance(db, ACC.distributorAR);
  const supplierBook = -(await balance(db, ACC.supplierAP));
  const supplier = biocosToday ?? supplierBook;
  const have = fromPaisa(toPaisa(cash) + toPaisa(stock) + toPaisa(customers) + toPaisa(Math.max(0, distributors)));
  const owe = fromPaisa(toPaisa(supplier) + toPaisa(Math.max(0, -distributors)));
  return {
    period: { thisFrom: m0, thisTo: m0e, lastFrom: m1, lastTo: m1e, sameDay },
    thisMonth, lastMonth, lastToDate, months,
    position: { cash, stock, customers, distributors, supplier, have, owe, worth: fromPaisa(toPaisa(have) - toPaisa(owe)) },
  };
}
