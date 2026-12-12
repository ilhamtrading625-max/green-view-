// Two-currency accounting: books in Afghani (AFN); a supplier such as Biocos can be kept in its own currency (PKR).
//
// How it works
// - Every supplier entry stores both amounts: the PKR amount (matches Biocos' own statement) and the AFN value.
// - A bill is valued at that day's rate. A payment records the PKR sent and the AFN it actually cost you.
// - The payment clears the bill at the AFN value the account is carried at (its average rate). Any difference is
//   the exchange gain or loss, posted automatically to account 4950. Transfer fees (hawala/sarafi/bank) go to 6180.
import type { Db } from '../db/types.ts';
import { insert } from '../db/types.ts';
import { audit } from './audit.ts';
import { requirePermission, type User } from './auth.ts';
import { ACC } from './catalog.ts';
import { postJournal } from './ledger.ts';
import { nextNumber } from './numbering.ts';
import { assertDate, BusinessError, fromPaisa, nowLocal, toPaisa, todayLocal, CURRENCY } from './util.ts';

export const BASE = CURRENCY; // 'AFN'
export type Channel = 'hawala' | 'sarafi' | 'bank' | 'cash';
export const CHANNELS: Channel[] = ['hawala', 'sarafi', 'bank', 'cash'];

const r8 = (v: number) => Math.round(v * 1e8) / 1e8;

function checkCurrency(c: string): string {
  const u = c.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(u)) throw new BusinessError('invalid_currency', `Invalid currency code: ${c}`);
  return u;
}

// ───────── Rates ─────────

/** Saves the rate for a day: how many AFN for 1 unit of the foreign currency (e.g. 1 PKR = 0.25 AFN). */
export async function setRate(db: Db, actor: User, date: string, from: string, rate: number, source = '', note = ''): Promise<void> {
  await requirePermission(db, actor, 'fx.set');
  assertDate(date, 'rate date');
  const f = checkCurrency(from);
  if (f === BASE) throw new BusinessError('invalid_currency', `${BASE} is the base currency.`);
  if (!Number.isFinite(rate) || rate <= 0 || rate > 1e6) throw new BusinessError('invalid_rate', 'Rate must be a positive number.');
  await db.tx(async (tx) => {
    const now = nowLocal();
    const old = await tx.one<{ id: number; rate: string }>('SELECT id, rate FROM exchange_rates WHERE rate_date = ? AND from_currency = ? AND to_currency = ?', [date, f, BASE]);
    if (old) {
      await tx.run('UPDATE exchange_rates SET rate = ?, source = ?, note = ?, updated_at = ? WHERE id = ?', [r8(rate), source.slice(0, 60) || null, note.slice(0, 255) || null, now, old.id]);
      await audit(tx, actor.id, 'fx.rate_changed', 'exchange_rates', old.id, { rate: Number(old.rate) }, { rate: r8(rate), date, from: f });
    } else {
      const id = await insert(tx, 'exchange_rates', { rate_date: date, from_currency: f, to_currency: BASE, rate: r8(rate), source: source.slice(0, 60) || null, note: note.slice(0, 255) || null, created_by: actor.id, created_at: now, updated_at: now });
      await audit(tx, actor.id, 'fx.rate_set', 'exchange_rates', id, null, { rate: r8(rate), date, from: f });
    }
  });
}

/** Latest rate on or before the date, or null if none has been entered. */
export async function rateOn(db: Db, from: string, date = todayLocal()): Promise<{ rate: number; date: string } | null> {
  const r = await db.one<{ rate: string; rate_date: string }>(
    `SELECT rate, rate_date FROM exchange_rates WHERE from_currency = ? AND to_currency = ? AND rate_date <= ? ORDER BY rate_date DESC LIMIT 1`,
    [checkCurrency(from), BASE, date]);
  return r ? { rate: Number(r.rate), date: String(r.rate_date).slice(0, 10) } : null;
}

export async function rateHistory(db: Db, from: string, limit = 60) {
  return db.all<{ rate_date: string; rate: string; source: string | null; note: string | null; name: string | null }>(
    `SELECT r.rate_date, r.rate, r.source, r.note, u.name FROM exchange_rates r LEFT JOIN users u ON u.id = r.created_by
      WHERE r.from_currency = ? AND r.to_currency = ? ORDER BY r.rate_date DESC LIMIT ${Math.max(1, Math.min(500, Math.floor(limit)))}`,
    [checkCurrency(from), BASE]);
}

// ───────── Supplier account in its own currency ─────────

export interface SupplierFx {
  id: number; name: string; currency: string;
  /** What we owe in the supplier's currency (positive = we owe). */
  owedFc: number;
  /** The same debt in AFN as carried in the books (at the rates of the bills). */
  owedBase: number;
  /** Today's AFN value of the debt at the latest rate (null if no rate entered). */
  owedBaseToday: number | null;
  latestRate: { rate: number; date: string } | null;
}

export async function supplierFx(db: Db, supplierId: number): Promise<SupplierFx> {
  const s = await db.one<{ id: number; name: string; currency: string }>('SELECT id, name, currency FROM suppliers WHERE id = ?', [supplierId]);
  if (!s) throw new BusinessError('not_found', 'Supplier not found.');
  const b = await db.one<{ dr: string | null; cr: string | null; fdr: string | null; fcr: string | null }>(
    `SELECT SUM(l.debit) AS dr, SUM(l.credit) AS cr, SUM(l.fc_debit) AS fdr, SUM(l.fc_credit) AS fcr
       FROM journal_lines l JOIN accounts a ON a.id = l.account_id
      WHERE a.code = ? AND l.party_type = 'supplier' AND l.party_id = ?`, [ACC.supplierAP, supplierId]);
  const owedBase = fromPaisa(toPaisa(b?.cr) - toPaisa(b?.dr));
  const owedFc = s.currency === BASE ? owedBase : fromPaisa(toPaisa(b?.fcr) - toPaisa(b?.fdr));
  let latestRate = s.currency === BASE ? { rate: 1, date: todayLocal() } : await rateOn(db, s.currency);
  if (!latestRate && s.currency !== BASE) {
    // No daily rate entered yet: use the last rate recorded on this account (e.g. the opening balance).
    const last = await db.one<{ fx_rate: string; entry_date: string }>(
      `SELECT l.fx_rate, e.entry_date FROM journal_lines l JOIN journal_entries e ON e.id = l.journal_entry_id
        WHERE l.party_type = 'supplier' AND l.party_id = ? AND l.fx_rate IS NOT NULL ORDER BY e.entry_date DESC, l.id DESC LIMIT 1`, [supplierId]);
    if (last) latestRate = { rate: Number(last.fx_rate), date: String(last.entry_date).slice(0, 10) };
  }
  return {
    id: s.id, name: s.name, currency: s.currency, owedFc, owedBase,
    owedBaseToday: latestRate ? fromPaisa(Math.round(owedFc * latestRate.rate * 100)) : null,
    latestRate,
  };
}

async function supplierCurrency(db: Db, supplierId: number): Promise<string> {
  const s = await db.one<{ currency: string }>('SELECT currency FROM suppliers WHERE id = ?', [supplierId]);
  if (!s) throw new BusinessError('not_found', 'Supplier not found.');
  return s.currency;
}

async function resolveRate(db: Db, currency: string, date: string, given?: number | null): Promise<number> {
  if (currency === BASE) return 1;
  if (given !== undefined && given !== null && Number(given) > 0) return Number(given);
  const r = await rateOn(db, currency, date);
  if (!r) throw new BusinessError('no_rate', `No ${currency} rate entered for ${date}. Enter the rate first (Exchange rates).`);
  return r.rate;
}

/**
 * Opening balance with a supplier in its currency (what we owed on the start date).
 * Dr Opening Balance Equity, Cr Supplier payable (with the foreign amount).
 */
export async function supplierOpening(db: Db, actor: User, p: { supplierId: number; date: string; amountFc: number; rate?: number | null; note?: string }): Promise<number> {
  await requirePermission(db, actor, 'accounts.opening_balance');
  assertDate(p.date);
  const amt = Number(p.amountFc);
  if (!Number.isFinite(amt) || amt === 0) throw new BusinessError('invalid_amount', 'Enter the opening amount.');
  const cur = await supplierCurrency(db, p.supplierId);
  const rate = await resolveRate(db, cur, p.date, p.rate);
  const base = fromPaisa(Math.round(Math.abs(amt) * rate * 100));
  const fc = fromPaisa(toPaisa(Math.abs(amt)));
  const owe = amt > 0; // positive: we owe the supplier; negative: supplier holds our advance
  return postJournal(db, {
    date: p.date, memo: `Opening balance ${cur} ${fc}${cur !== BASE ? ` @ ${rate}` : ''}${p.note ? ` – ${p.note}` : ''}`,
    sourceType: 'supplier_opening', sourceId: p.supplierId, userId: actor.id, source: 'opening',
    lines: [
      { account: ACC.openingEquity, debit: owe ? base : 0, credit: owe ? 0 : base },
      { account: ACC.supplierAP, debit: owe ? 0 : base, credit: owe ? base : 0, partyType: 'supplier', partyId: p.supplierId,
        fcCurrency: cur, fcDebit: owe ? 0 : fc, fcCredit: owe ? fc : 0, fxRate: rate },
    ],
  });
}

/**
 * Supplier bill entered as a total (until itemised purchase invoices are used): Dr Inventory, Cr Supplier.
 * Used by the purchase module with the same rules.
 */
export async function supplierBillLines(db: Db, supplierId: number, date: string, amountFc: number, rate?: number | null) {
  const cur = await supplierCurrency(db, supplierId);
  const r = await resolveRate(db, cur, date, rate);
  const fc = fromPaisa(toPaisa(amountFc));
  const base = fromPaisa(Math.round(fc * r * 100));
  return { currency: cur, rate: r, fc, base, apLine: { account: ACC.supplierAP, credit: base, partyType: 'supplier' as const, partyId: supplierId, fcCurrency: cur, fcCredit: fc, fxRate: r } };
}

export interface SupplierPaymentInput {
  supplierId: number;
  date: string;
  /** Amount sent, in the supplier's currency (e.g. PKR 500,000). */
  amountFc: number;
  /** What it actually cost in AFN (cash given to the hawaladar / sarafi / bank), not counting the fee. */
  baseAmount: number;
  channel: Channel;
  /** Paid from: cash (1100) or bank (1110). */
  paidFrom: 'cash' | 'bank';
  /** Transfer fee in AFN, posted to Money Transfer Charges. */
  fee?: number;
  reference?: string;
  notes?: string;
}

/**
 * Pays a supplier in its currency.
 * Dr Supplier (AFN carrying value, PKR amount) · Cr Cash/Bank (AFN paid) · difference → Exchange gain/loss · fee → 6180.
 */
export async function paySupplier(db: Db, actor: User, p: SupplierPaymentInput): Promise<{ paymentId: number; journalId: number; voucherNo: string; fxResult: number }> {
  await requirePermission(db, actor, 'payments.create');
  assertDate(p.date, 'payment date');
  if (!CHANNELS.includes(p.channel)) throw new BusinessError('invalid', 'Choose how the money was sent: hawala, sarafi, bank or cash.');
  const fcPaid = fromPaisa(toPaisa(p.amountFc));
  const basePaid = fromPaisa(toPaisa(p.baseAmount));
  const fee = fromPaisa(toPaisa(p.fee ?? 0));
  if (!(fcPaid > 0)) throw new BusinessError('invalid_amount', 'Enter the amount sent to the supplier.');
  if (!(basePaid > 0)) throw new BusinessError('invalid_amount', `Enter what it cost in ${BASE}.`);
  if (fee < 0) throw new BusinessError('invalid_amount', 'Fee cannot be negative.');

  return db.tx(async (tx) => {
    const acct = await supplierFx(tx, p.supplierId);
    const cur = acct.currency;
    if (cur === BASE && fcPaid !== basePaid) throw new BusinessError('invalid_amount', `This supplier is kept in ${BASE}; both amounts must be the same.`);
    const effRate = r8(basePaid / fcPaid);

    // Value the PKR being cleared at the account's carrying (average) rate; anything beyond the debt is an advance at today's cost.
    let clearBase = basePaid;
    if (cur !== BASE && acct.owedFc > 0) {
      const carryRate = acct.owedBase / acct.owedFc;
      const coveredFc = Math.min(fcPaid, acct.owedFc);
      const coveredBase = coveredFc === acct.owedFc ? acct.owedBase : fromPaisa(Math.round(coveredFc * carryRate * 100));
      const advanceFc = fcPaid - coveredFc;
      clearBase = fromPaisa(toPaisa(coveredBase) + Math.round(advanceFc * effRate * 100));
    }
    const diff = fromPaisa(toPaisa(basePaid) - toPaisa(clearBase)); // > 0 loss (paid more AFN), < 0 gain

    const voucherNo = await nextNumber(tx, 'payment');
    const now = nowLocal();
    const paymentId = await insert(tx, 'payments', {
      voucher_no: voucherNo, payment_date: p.date, direction: 'out', party_type: 'supplier', party_id: p.supplierId,
      amount: basePaid, method: p.paidFrom === 'bank' ? 'bank' : 'cash', reference: p.reference?.slice(0, 100) || null,
      status: 'posted', notes: p.notes?.slice(0, 2000) || null, currency: cur, amount_fc: fcPaid, fx_rate: effRate,
      channel: p.channel, fee, created_by: actor.id, created_at: now, updated_at: now,
    });
    const cashAcc = p.paidFrom === 'bank' ? ACC.bank : ACC.cash;
    const journalId = await postJournal(tx, {
      date: p.date, sourceType: 'payment', sourceId: paymentId, userId: actor.id,
      memo: `${voucherNo} ${acct.name}: ${cur} ${fcPaid} via ${p.channel} = ${BASE} ${basePaid} (rate ${effRate})`,
      lines: [
        { account: ACC.supplierAP, debit: clearBase, partyType: 'supplier', partyId: p.supplierId, fcCurrency: cur, fcDebit: fcPaid, fxRate: effRate },
        { account: cashAcc, credit: fromPaisa(toPaisa(basePaid) + toPaisa(fee)) },
        ...(diff !== 0 ? [{ account: ACC.fxGainLoss, debit: diff > 0 ? diff : 0, credit: diff < 0 ? -diff : 0, description: diff > 0 ? 'Exchange loss' : 'Exchange gain' }] : []),
        ...(fee > 0 ? [{ account: ACC.transferFees, debit: fee, description: `${p.channel} fee` }] : []),
      ],
    });
    await tx.run('UPDATE payments SET journal_entry_id = ? WHERE id = ?', [journalId, paymentId]);
    await audit(tx, actor.id, 'supplier.paid', 'payments', paymentId, null, { supplier: p.supplierId, currency: cur, amount_fc: fcPaid, amount_base: basePaid, fee, channel: p.channel, exchange_result: diff });
    return { paymentId, journalId, voucherNo, fxResult: diff };
  });
}

export interface StatementRow { date: string; entryNo: string; memo: string; fcDebit: number; fcCredit: number; baseDebit: number; baseCredit: number; rate: number | null; balanceFc: number; balanceBase: number; status: string }

/** Supplier statement with both currencies and running balances (positive = we owe). */
export async function supplierStatement(db: Db, supplierId: number): Promise<StatementRow[]> {
  const cur = await supplierCurrency(db, supplierId);
  const rows = await db.all<{ entry_date: string; entry_no: string; memo: string; status: string; debit: string; credit: string; fc_debit: string; fc_credit: string; fx_rate: string | null }>(
    `SELECT e.entry_date, e.entry_no, e.memo, e.status, l.debit, l.credit, l.fc_debit, l.fc_credit, l.fx_rate
       FROM journal_lines l JOIN journal_entries e ON e.id = l.journal_entry_id JOIN accounts a ON a.id = l.account_id
      WHERE a.code = ? AND l.party_type = 'supplier' AND l.party_id = ? ORDER BY e.entry_date, e.id`, [ACC.supplierAP, supplierId]);
  let bf = 0;
  let bb = 0;
  return rows.map((r) => {
    const fd = cur === BASE ? Number(r.debit) : Number(r.fc_debit);
    const fcr = cur === BASE ? Number(r.credit) : Number(r.fc_credit);
    bf += toPaisa(fcr) - toPaisa(fd);
    bb += toPaisa(r.credit) - toPaisa(r.debit);
    return {
      date: String(r.entry_date).slice(0, 10), entryNo: r.entry_no, memo: r.memo, status: r.status,
      fcDebit: fd, fcCredit: fcr, baseDebit: Number(r.debit), baseCredit: Number(r.credit),
      rate: r.fx_rate === null ? null : Number(r.fx_rate), balanceFc: fromPaisa(bf), balanceBase: fromPaisa(bb),
    };
  });
}
