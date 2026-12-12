import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sqliteWithSchema } from '../src/lib/db/sqlite.ts';
import { seed } from '../src/lib/core/seed.ts';
import { createUser, type User } from '../src/lib/core/auth.ts';
import { balance, postJournal, reverseJournal, trialBalance } from '../src/lib/core/ledger.ts';
import { paySupplier, rateOn, setRate, supplierBillLines, supplierFx, supplierOpening, supplierStatement } from '../src/lib/core/fx.ts';

async function setup() {
  const db = sqliteWithSchema();
  await seed(db);
  const id = await createUser(db, { name: 'Owner', email: 'o@gv.af', password: 'Owner#2026pass', user_type: 'owner' });
  const owner = (await db.one<User>('SELECT * FROM users WHERE id = ?', [id]))!;
  const biocos = (await db.one<{ id: number; currency: string }>("SELECT id, currency FROM suppliers WHERE code = 'BIOCOS'"))!;
  // Cash to pay from
  await postJournal(db, { date: '2026-12-01', memo: 'Capital', sourceType: 'manual', userId: owner.id, lines: [{ account: '1100', debit: 5_000_000 }, { account: '3100', credit: 5_000_000 }] });
  return { db, owner, biocos };
}

/** A bill entered as a total, like the purchase module will post it. */
async function bill(db: any, owner: User, supplierId: number, date: string, pkr: number, rate?: number) {
  const b = await supplierBillLines(db, supplierId, date, pkr, rate);
  return postJournal(db, { date, memo: 'Biocos bill', sourceType: 'purchase_invoice', userId: owner.id, lines: [{ account: '1300', debit: b.base }, b.apLine] });
}

test('Biocos is kept in PKR; rates are looked up by date', async () => {
  const { db, owner, biocos } = await setup();
  assert.equal(biocos.currency, 'PKR');
  await setRate(db, owner, '2026-12-01', 'pkr', 0.25, 'Sarafi Kabul');
  await setRate(db, owner, '2026-12-10', 'PKR', 0.26);
  assert.deepEqual(await rateOn(db, 'PKR', '2026-12-05'), { rate: 0.25, date: '2026-12-01' });
  assert.deepEqual(await rateOn(db, 'PKR', '2026-12-12'), { rate: 0.26, date: '2026-12-10' });
  assert.equal(await rateOn(db, 'PKR', '2026-11-30'), null);
  await setRate(db, owner, '2026-12-10', 'PKR', 0.255); // correcting a day's rate replaces it
  assert.equal((await rateOn(db, 'PKR', '2026-12-10'))!.rate, 0.255);
  await assert.rejects(setRate(db, owner, '2026-12-11', 'PKR', -1), /positive/);
  await assert.rejects(setRate(db, owner, '2026-12-11', 'AFN', 1), /base currency/);
});

test('bill in PKR, payment when the rate has risen: exchange loss is posted, Biocos account clears in PKR', async () => {
  const { db, owner, biocos } = await setup();
  await setRate(db, owner, '2026-12-01', 'PKR', 0.25);
  await bill(db, owner, biocos.id, '2026-12-02', 1_000_000); // = AFN 250,000
  let acct = await supplierFx(db, biocos.id);
  assert.equal(acct.owedFc, 1_000_000);
  assert.equal(acct.owedBase, 250_000);
  assert.equal(await balance(db, '1300'), 250_000);

  // Pay PKR 1,000,000 through hawala; it cost AFN 260,000 (rate 0.26) plus AFN 1,500 fee.
  const r = await paySupplier(db, owner, { supplierId: biocos.id, date: '2026-12-15', amountFc: 1_000_000, baseAmount: 260_000, channel: 'hawala', paidFrom: 'cash', fee: 1500, reference: 'H-778' });
  assert.equal(r.fxResult, 10_000, 'AFN 10,000 exchange loss');
  acct = await supplierFx(db, biocos.id);
  assert.equal(acct.owedFc, 0);
  assert.equal(acct.owedBase, 0);
  assert.equal(await balance(db, '4950'), 10_000, 'loss is a debit on Exchange Gain/Loss');
  assert.equal(await balance(db, '6180'), 1_500, 'hawala fee');
  assert.equal(await balance(db, '1100'), 5_000_000 - 261_500);
  const tb = await trialBalance(db);
  assert.equal(tb.totalDebit, tb.totalCredit);
});

test('part payment clears at the average rate; later payment at a lower rate gives an exchange gain', async () => {
  const { db, owner, biocos } = await setup();
  await bill(db, owner, biocos.id, '2026-12-02', 600_000, 0.25); // AFN 150,000
  await bill(db, owner, biocos.id, '2026-12-03', 400_000, 0.27); // AFN 108,000 → total PKR 1,000,000 = AFN 258,000 (avg 0.258)
  await paySupplier(db, owner, { supplierId: biocos.id, date: '2026-12-10', amountFc: 500_000, baseAmount: 125_000, channel: 'sarafi', paidFrom: 'cash' });
  let acct = await supplierFx(db, biocos.id);
  assert.equal(acct.owedFc, 500_000);
  assert.equal(acct.owedBase, 129_000, 'half the debt cleared at the 0.258 average');
  assert.equal(await balance(db, '4950'), -4_000, 'gain: paid AFN 125,000 for debt carried at 129,000');
  await setRate(db, owner, '2026-12-11', 'PKR', 0.24);
  acct = await supplierFx(db, biocos.id);
  assert.equal(acct.owedBaseToday, 120_000, "today's AFN value of PKR 500,000");
});

test('paying more than owed creates an advance with no false gain or loss', async () => {
  const { db, owner, biocos } = await setup();
  await bill(db, owner, biocos.id, '2026-12-02', 200_000, 0.25); // AFN 50,000
  const r = await paySupplier(db, owner, { supplierId: biocos.id, date: '2026-12-05', amountFc: 300_000, baseAmount: 78_000, channel: 'bank', paidFrom: 'bank' });
  // 200,000 PKR cleared at 0.25 = 50,000; extra 100,000 PKR at payment rate 0.26 = 26,000 → total cleared 76,000, loss 2,000
  assert.equal(r.fxResult, 2_000);
  const acct = await supplierFx(db, biocos.id);
  assert.equal(acct.owedFc, -100_000, 'Biocos holds PKR 100,000 advance');
  assert.equal(acct.owedBase, -26_000);
});

test('opening balance in PKR, statement shows both currencies, reversal keeps PKR in step', async () => {
  const { db, owner, biocos } = await setup();
  await assert.rejects(supplierOpening(db, owner, { supplierId: biocos.id, date: '2026-12-01', amountFc: 750_000 }), /No PKR rate/);
  await supplierOpening(db, owner, { supplierId: biocos.id, date: '2026-12-01', amountFc: 750_000, rate: 0.25 });
  const pay = await paySupplier(db, owner, { supplierId: biocos.id, date: '2026-12-05', amountFc: 250_000, baseAmount: 63_000, channel: 'hawala', paidFrom: 'cash' });
  const st = await supplierStatement(db, biocos.id);
  assert.equal(st.length, 2);
  assert.equal(st[0].balanceFc, 750_000);
  assert.equal(st[1].balanceFc, 500_000);
  assert.equal(st[1].balanceBase, 125_000);
  await reverseJournal(db, pay.journalId, 'Hawala cancelled', owner.id);
  const acct = await supplierFx(db, biocos.id);
  assert.equal(acct.owedFc, 750_000);
  assert.equal(acct.owedBase, 187_500);
  assert.equal(await balance(db, '4950'), 0);
});

test('payment needs permission and sensible amounts', async () => {
  const { db, owner, biocos } = await setup();
  const sid = await createUser(db, { name: 'Store', email: 's@gv.af', password: 'storePass1', user_type: 'employee', roles: ['Storekeeper'] });
  const store = (await db.one<User>('SELECT * FROM users WHERE id = ?', [sid]))!;
  await assert.rejects(paySupplier(db, store, { supplierId: biocos.id, date: '2026-12-05', amountFc: 1, baseAmount: 1, channel: 'cash', paidFrom: 'cash' }), /do not have permission/);
  await assert.rejects(paySupplier(db, owner, { supplierId: biocos.id, date: '2026-12-05', amountFc: 0, baseAmount: 1, channel: 'cash', paidFrom: 'cash' }), /amount sent/);
  await assert.rejects(paySupplier(db, owner, { supplierId: biocos.id, date: '2026-12-05', amountFc: 10, baseAmount: 3, channel: 'pigeon' as any, paidFrom: 'cash' }), /hawala, sarafi, bank or cash/);
  await assert.rejects(setRate(db, store, '2026-12-01', 'PKR', 0.25), /do not have permission/);
});
