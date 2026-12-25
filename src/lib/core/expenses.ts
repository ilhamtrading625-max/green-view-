// Daily expenses paid in cash (or from the bank): Dr expense head, Cr Cash in Hand / Bank.
// Totals read every expense line in the books, so imported cash-book expenses count too.
import type { Db, Param } from '../db/types.ts';
import { insert, update } from '../db/types.ts';
import { audit } from './audit.ts';
import { requirePermission, type User } from './auth.ts';
import { ACC } from './catalog.ts';
import { postJournal } from './ledger.ts';
import { nextNumber } from './numbering.ts';
import { assertDate, BusinessError, fromPaisa, nowLocal, toPaisa } from './util.ts';

export async function expenseCategories(db: Db): Promise<Array<{ id: number; name: string; nameUr: string | null; code: string }>> {
  const rows = await db.all<{ id: number; name: string; name_ur: string | null; code: string }>(
    'SELECT c.id, c.name, c.name_ur, a.code FROM expense_categories c JOIN accounts a ON a.id = c.account_id WHERE c.is_active = 1 ORDER BY a.code');
  return rows.map((r) => ({ id: r.id, name: r.name, nameUr: r.name_ur, code: r.code }));
}

export interface ExpenseInput { date: string; categoryId: number; amount: number; description: string; method?: 'cash' | 'bank' }

export async function addExpense(db: Db, actor: User, input: ExpenseInput): Promise<number> {
  await requirePermission(db, actor, 'expenses.create');
  assertDate(input.date, 'expense date');
  const amount = fromPaisa(toPaisa(input.amount));
  if (!(amount > 0)) throw new BusinessError('invalid_amount', 'Enter the amount.');
  const description = input.description.trim().replace(/\s+/g, ' ').slice(0, 255);
  if (!description) throw new BusinessError('required', 'Write what the money was spent on.');
  const method = input.method === 'bank' ? 'bank' : 'cash';
  return db.tx(async (tx) => {
    const cat = await tx.one<{ id: number; name: string; code: string }>('SELECT c.id, c.name, a.code FROM expense_categories c JOIN accounts a ON a.id = c.account_id WHERE c.id = ?', [input.categoryId]);
    if (!cat) throw new BusinessError('not_found', 'Choose the expense type.');
    const now = nowLocal();
    const voucher = await nextNumber(tx, 'expense');
    const id = await insert(tx, 'expenses', {
      voucher_no: voucher, expense_date: input.date, category_id: cat.id, description, amount, method, bank_account_id: null,
      status: 'posted', journal_entry_id: null, source: 'live', created_by: actor.id, created_at: now, updated_at: now,
    });
    const memo = `${description} (${voucher})`;
    const je = await postJournal(tx, {
      date: input.date, memo, sourceType: 'expense', sourceId: id, userId: actor.id,
      lines: [{ account: cat.code, debit: amount, description: memo }, { account: method === 'bank' ? ACC.bank : ACC.cash, credit: amount, description: memo }],
    });
    await update(tx, 'expenses', { journal_entry_id: je }, 'id = ?', [id]);
    await audit(tx, actor.id, 'expense.created', 'expenses', id, null, { voucher, amount, category: cat.name });
    return id;
  });
}

export interface ExpenseLine { date: string; account: string; code: string; memo: string; amount: number }

/** Every expense booked in a period (newest first), from any source. */
export async function expenseLines(db: Db, from: string, to: string, code?: string): Promise<ExpenseLine[]> {
  const args: Param[] = [from, to];
  let extra = '';
  if (code) { extra = ' AND a.code = ?'; args.push(code); }
  const rows = await db.all<{ entry_date: string; name: string; code: string; memo: string; description: string | null; debit: string; credit: string }>(
    `SELECT e.entry_date, a.name, a.code, e.memo, l.description, l.debit, l.credit FROM journal_lines l
       JOIN journal_entries e ON e.id = l.journal_entry_id JOIN accounts a ON a.id = l.account_id
      WHERE a.type = 'expense' AND a.is_group = 0 AND a.code >= '6000' AND e.entry_date BETWEEN ? AND ?${extra}
      ORDER BY e.entry_date DESC, e.id DESC LIMIT 500`, args);
  return rows.map((r) => ({ date: String(r.entry_date).slice(0, 10), account: r.name, code: r.code, memo: r.description || r.memo, amount: fromPaisa(toPaisa(r.debit) - toPaisa(r.credit)) }));
}
