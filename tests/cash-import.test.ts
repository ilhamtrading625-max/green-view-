import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sqliteWithSchema } from '../src/lib/db/sqlite.ts';
import { seed } from '../src/lib/core/seed.ts';
import { createUser, type User } from '../src/lib/core/auth.ts';
import { createCustomer, listCustomers } from '../src/lib/core/customers.ts';
import { cashBookSummary, checkCashBook, postCashBook, stageCashBook } from '../src/lib/core/cash-import.ts';
import { trialBalance } from '../src/lib/core/ledger.ts';

const HEAD = 'date,type,kind,name,account,amount,note,ref';
// Made-up names and numbers (not real data).
const GOOD = [HEAD,
  '2026-11-19,in,opening,Cash,3900,1000,,',
  '2026-11-21,in,customer,دوکان الف,1200,300,,1KBCS',
  '2026-11-21,in,customer,مشتری نو,1200,50,,2KBCS',
  '2026-11-22,in,cash_sale,نقدی,4100,20,,3KBCS',
  '2026-11-22,out,expense,نان چاشت,6190,70,,1KBEA',
  '2026-11-23,out,staff,کارمند,6110,100,,1KBEM',
  '2026-11-24,out,owner,مالک,3200,200,,1KBOW',
].join('\n');
const enc = (s: string) => new TextEncoder().encode(s);
async function setup() {
  const db = sqliteWithSchema();
  await seed(db);
  const id = await createUser(db, { name: 'Owner', email: 'o@gv.af', password: 'Owner#2026pass', user_type: 'owner' });
  return { db, owner: (await db.one<User>('SELECT * FROM users WHERE id = ?', [id]))! };
}

test('cash book check: totals and bad lines', () => {
  const c = checkCashBook(GOOD);
  assert.deepEqual(c.errors, []);
  assert.equal(c.opening, 1000);
  assert.equal(c.totalIn, 370);
  assert.equal(c.totalOut, 370);
  assert.equal(c.closing, 1000);
  const bad = checkCashBook([HEAD, '19/11/2026,in,customer,,6190,abc', '2026-11-19,side,opening,x,1100,5'].join('\n'));
  assert.ok(bad.errors.some((e) => e.includes('date must')));
  assert.ok(bad.errors.some((e) => e.includes('must use account 1200')));
  assert.ok(bad.errors.some((e) => e.includes('cannot be used')));
  assert.ok(bad.errors.some((e) => e.includes('"in" or "out"')));
});

test('cash book posts balanced entries, matches customers, only once', async () => {
  const { db, owner } = await setup();
  const known = await createCustomer(db, owner, { name: 'دوکان الف' });
  const id = await stageCashBook(db, owner, 'cash.csv', enc(GOOD));
  const s = (await cashBookSummary(db, id))!;
  assert.deepEqual(s.newCustomers, ['مشتری نو']);
  const r = await postCashBook(db, owner, id);
  assert.equal(r.entries, 7);
  assert.equal(r.created, 1);
  const tb = (await trialBalance(db)).rows;
  assert.equal((await trialBalance(db)).totalDebit, (await trialBalance(db)).totalCredit);
  const bal = (code: string) => { const a = tb.find((x: any) => x.code === code)!; return Number(a.debit) - Number(a.credit); };
  assert.equal(bal('1100'), 1000);
  assert.equal(bal('6190'), 70);
  assert.equal(bal('3200'), 200);
  const list = await listCustomers(db, owner);
  assert.equal(list.find((c) => c.id === known)!.balance, -300);
  const id2 = await stageCashBook(db, owner, 'cash.csv', enc(GOOD));
  await assert.rejects(postCashBook(db, owner, id2), /already been saved once/);
});
