// Owner dashboard figures, all read from the ledger and stock records (never typed in).
import type { Db } from '../db/types.ts';
import { ACC } from './catalog.ts';
import { balance } from './ledger.ts';
import { stockValue } from './inventory.ts';
import { fromPaisa, todayPk, toPaisa } from './util.ts';

async function movement(db: Db, codes: string[], from: string, to: string): Promise<number> {
  const r = await db.one<{ dr: string | null; cr: string | null }>(
    `SELECT SUM(l.debit) AS dr, SUM(l.credit) AS cr FROM journal_lines l
       JOIN journal_entries e ON e.id = l.journal_entry_id JOIN accounts a ON a.id = l.account_id
      WHERE a.code IN (${codes.map(() => '?').join(',')}) AND e.entry_date BETWEEN ? AND ?`, [...codes, from, to]);
  return fromPaisa(toPaisa(r?.dr) - toPaisa(r?.cr));
}

export async function dashboardFigures(db: Db) {
  const today = todayPk();
  const monthStart = today.slice(0, 8) + '01';
  const expenseCodes = (await db.all<{ code: string }>("SELECT code FROM accounts WHERE type = 'expense' AND is_group = 0 AND code >= '6000'")).map((r) => r.code);
  const salesCodes = [ACC.salesRetail, ACC.salesDistributor, ACC.salesReturns, ACC.discounts];
  const salesMonth = -(await movement(db, salesCodes, monthStart, today));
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
