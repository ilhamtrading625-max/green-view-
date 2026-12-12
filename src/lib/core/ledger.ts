// Double-entry posting engine. Every money effect in the system goes through postJournal().
import type { Db } from '../db/types.ts';
import { insert, update } from '../db/types.ts';
import { audit } from './audit.ts';
import { nextNumber } from './numbering.ts';
import { assertDate, BusinessError, fromPaisa, nowLocal, toPaisa } from './util.ts';

export type PartyType = 'customer' | 'distributor' | 'supplier';

export interface JournalLine {
  account: string; // account code, e.g. '1100'
  debit?: number;
  credit?: number;
  partyType?: PartyType | null;
  partyId?: number | null;
  description?: string;
  /** Foreign-currency side of this line (e.g. the PKR amount on the Biocos account). */
  fcCurrency?: string | null;
  fcDebit?: number;
  fcCredit?: number;
  fxRate?: number | null;
}

export interface JournalInput {
  date: string;
  memo: string;
  sourceType: string;   // e.g. 'sales_invoice', 'manual'
  sourceId?: number | null;
  lines: JournalLine[];
  userId: number | null;
  source?: 'live' | 'historical' | 'opening';
  importBatchId?: number | null;
}

export async function postJournal(db: Db, input: JournalInput): Promise<number> {
  assertDate(input.date, 'entry date');
  const lines = input.lines.filter((l) => toPaisa(l.debit) !== 0 || toPaisa(l.credit) !== 0);
  if (lines.length < 2) throw new BusinessError('unbalanced', 'A journal entry needs at least two lines.');
  let dr = 0;
  let cr = 0;
  for (const l of lines) {
    const d = toPaisa(l.debit);
    const c = toPaisa(l.credit);
    if (d < 0 || c < 0) throw new BusinessError('negative', 'Debit and credit amounts cannot be negative.');
    if (d > 0 && c > 0) throw new BusinessError('both_sides', 'A line cannot have both a debit and a credit.');
    dr += d;
    cr += c;
  }
  if (dr !== cr) throw new BusinessError('unbalanced', `Entry does not balance: debit ${fromPaisa(dr)} vs credit ${fromPaisa(cr)}.`);

  return db.tx(async (tx) => {
    const fy = await tx.one<{ is_closed: number }>('SELECT is_closed FROM fiscal_years WHERE start_date <= ? AND end_date >= ?', [input.date, input.date]);
    if (fy && Number(fy.is_closed) === 1) throw new BusinessError('period_closed', `The fiscal year containing ${input.date} is closed.`);

    const resolved: Array<{ account_id: number; l: JournalLine }> = [];
    for (const l of lines) {
      const acc = await tx.one<{ id: number; is_group: number; is_active: number; party_type: string | null; name: string }>(
        'SELECT id, is_group, is_active, party_type, name FROM accounts WHERE code = ?', [l.account]);
      if (!acc) throw new BusinessError('no_account', `Account ${l.account} does not exist.`);
      if (Number(acc.is_group) === 1) throw new BusinessError('group_account', `Cannot post to group account ${acc.name}.`);
      if (Number(acc.is_active) !== 1) throw new BusinessError('inactive_account', `Account ${acc.name} is inactive.`);
      if (acc.party_type && (!l.partyType || !l.partyId)) {
        throw new BusinessError('party_required', `Account ${acc.name} needs a ${acc.party_type} on every line.`);
      }
      resolved.push({ account_id: acc.id, l });
    }

    const now = nowLocal();
    const entryNo = await nextNumber(tx, 'journal');
    const id = await insert(tx, 'journal_entries', {
      entry_no: entryNo, entry_date: input.date, memo: input.memo.slice(0, 255), source_type: input.sourceType,
      source_id: input.sourceId ?? null, status: 'posted', source: input.source ?? 'live',
      import_batch_id: input.importBatchId ?? null, created_by: input.userId, created_at: now, updated_at: now,
    });
    for (const { account_id, l } of resolved) {
      await insert(tx, 'journal_lines', {
        journal_entry_id: id, account_id, debit: fromPaisa(toPaisa(l.debit)), credit: fromPaisa(toPaisa(l.credit)),
        party_type: l.partyType ?? null, party_id: l.partyId ?? null, description: l.description?.slice(0, 255) ?? null,
        fc_currency: l.fcCurrency ?? null, fc_debit: fromPaisa(toPaisa(l.fcDebit)), fc_credit: fromPaisa(toPaisa(l.fcCredit)),
        fx_rate: l.fxRate ?? null,
      });
    }
    return id;
  });
}

/** Cancels a posted entry by posting its mirror image. The original is kept and marked reversed. */
export async function reverseJournal(db: Db, entryId: number, reason: string, userId: number, date?: string): Promise<number> {
  if (!reason.trim()) throw new BusinessError('reason_required', 'A reason is required to reverse an entry.');
  return db.tx(async (tx) => {
    const e = await tx.one<{ id: number; entry_no: string; entry_date: string; memo: string; status: string; source_type: string; source_id: number | null }>(
      `SELECT * FROM journal_entries WHERE id = ?${tx.lock}`, [entryId]);
    if (!e) throw new BusinessError('not_found', 'Journal entry not found.');
    if (e.status !== 'posted') throw new BusinessError('already_reversed', `Entry ${e.entry_no} is already reversed.`);
    if (e.source_type === 'reversal') throw new BusinessError('is_reversal', 'A reversal entry cannot itself be reversed; post a new entry instead.');
    const lines = await tx.all<{ code: string; debit: string; credit: string; party_type: PartyType | null; party_id: number | null; description: string | null; fc_currency: string | null; fc_debit: string; fc_credit: string; fx_rate: string | null }>(
      'SELECT a.code, l.debit, l.credit, l.party_type, l.party_id, l.description, l.fc_currency, l.fc_debit, l.fc_credit, l.fx_rate FROM journal_lines l JOIN accounts a ON a.id = l.account_id WHERE l.journal_entry_id = ?', [entryId]);
    const revId = await postJournal(tx, {
      date: date ?? String(e.entry_date).slice(0, 10), memo: `Reversal of ${e.entry_no}: ${reason}`, sourceType: 'reversal', sourceId: e.id,
      userId, lines: lines.map((l) => ({ account: l.code, debit: Number(l.credit), credit: Number(l.debit), partyType: l.party_type, partyId: l.party_id, description: l.description ?? undefined,
        fcCurrency: l.fc_currency, fcDebit: Number(l.fc_credit), fcCredit: Number(l.fc_debit), fxRate: l.fx_rate === null ? null : Number(l.fx_rate) })),
    });
    await update(tx, 'journal_entries', { reverses_id: e.id, reason: reason.slice(0, 255) }, 'id = ?', [revId]);
    await update(tx, 'journal_entries', { status: 'reversed', reversed_by_id: revId, updated_at: nowLocal() }, 'id = ?', [e.id]);
    await audit(tx, userId, 'journal.reversed', 'journal_entries', e.id, { status: 'posted' }, { status: 'reversed', reversal_id: revId, reason });
    return revId;
  });
}

/** Balance as debit minus credit (positive = debit balance). */
export async function balance(db: Db, accountCode: string, opts: { partyType?: PartyType; partyId?: number; upTo?: string } = {}): Promise<number> {
  const where = ['a.code = ?'];
  const params: Array<string | number> = [accountCode];
  if (opts.partyType) { where.push('l.party_type = ?'); params.push(opts.partyType); }
  if (opts.partyId) { where.push('l.party_id = ?'); params.push(opts.partyId); }
  if (opts.upTo) { where.push('e.entry_date <= ?'); params.push(opts.upTo); }
  const r = await db.one<{ dr: string | null; cr: string | null }>(
    `SELECT SUM(l.debit) AS dr, SUM(l.credit) AS cr FROM journal_lines l
       JOIN journal_entries e ON e.id = l.journal_entry_id JOIN accounts a ON a.id = l.account_id
      WHERE ${where.join(' AND ')}`, params);
  return fromPaisa(toPaisa(r?.dr) - toPaisa(r?.cr));
}

/** Party balance across all accounts for that party type (e.g. a distributor's running account). */
export async function partyBalance(db: Db, partyType: PartyType, partyId: number, upTo?: string): Promise<number> {
  const params: Array<string | number> = [partyType, partyId];
  let dateSql = '';
  if (upTo) { dateSql = ' AND e.entry_date <= ?'; params.push(upTo); }
  const r = await db.one<{ dr: string | null; cr: string | null }>(
    `SELECT SUM(l.debit) AS dr, SUM(l.credit) AS cr FROM journal_lines l JOIN journal_entries e ON e.id = l.journal_entry_id
      WHERE l.party_type = ? AND l.party_id = ?${dateSql}`, params);
  return fromPaisa(toPaisa(r?.dr) - toPaisa(r?.cr));
}

export interface TrialBalanceRow { code: string; name: string; type: string; debit: number; credit: number }

export async function trialBalance(db: Db, upTo?: string): Promise<{ rows: TrialBalanceRow[]; totalDebit: number; totalCredit: number }> {
  const params: string[] = [];
  let dateSql = '';
  if (upTo) { dateSql = ' AND e.entry_date <= ?'; params.push(upTo); }
  const raw = await db.all<{ code: string; name: string; type: string; dr: string | null; cr: string | null }>(
    `SELECT a.code, a.name, a.type, SUM(l.debit) AS dr, SUM(l.credit) AS cr
       FROM accounts a JOIN journal_lines l ON l.account_id = a.id JOIN journal_entries e ON e.id = l.journal_entry_id
      WHERE 1 = 1${dateSql} GROUP BY a.code, a.name, a.type ORDER BY a.code`, params);
  let td = 0;
  let tc = 0;
  const rows = raw.map((r) => {
    const net = toPaisa(r.dr) - toPaisa(r.cr);
    const row = { code: r.code, name: r.name, type: r.type, debit: net > 0 ? fromPaisa(net) : 0, credit: net < 0 ? fromPaisa(-net) : 0 };
    td += toPaisa(row.debit);
    tc += toPaisa(row.credit);
    return row;
  }).filter((r) => r.debit !== 0 || r.credit !== 0);
  return { rows, totalDebit: fromPaisa(td), totalCredit: fromPaisa(tc) };
}
