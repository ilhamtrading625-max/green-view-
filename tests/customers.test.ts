import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sqliteWithSchema } from '../src/lib/db/sqlite.ts';
import { seed } from '../src/lib/core/seed.ts';
import { createUser, type User } from '../src/lib/core/auth.ts';
import { checkReceivables, createCustomer, customerStatement, getCustomer, listCustomers, postReceivables, receivablesSummary, stageReceivables } from '../src/lib/core/customers.ts';
import { trialBalance } from '../src/lib/core/ledger.ts';

const HEAD = 'no,name,address,phone,branch,balance';
// Made-up names and numbers (not real data).
const GOOD = [HEAD, '1,دوکان الف,کابل,0700 000 001,مرکزی,2330', '2,کارمند ب,,,مرکزی,1139', '3,مشتری ج,,,مرکزی,-500', '4,صفر,,,مرکزی,0'].join('\n');
const enc = (s: string) => new TextEncoder().encode(s);
async function setup() {
  const db = sqliteWithSchema();
  await seed(db);
  const id = await createUser(db, { name: 'Owner', email: 'o@gv.af', password: 'Owner#2026pass', user_type: 'owner' });
  return { db, owner: (await db.one<User>('SELECT * FROM users WHERE id = ?', [id]))! };
}

test('receivables check: totals, duplicates, bad numbers', () => {
  const c = checkReceivables(GOOD);
  assert.deepEqual(c.errors, []);
  assert.equal(c.total, 2969);
  assert.equal(c.rows[0].phone, '0700000001');
  const bad = checkReceivables([HEAD, '1,A,,,,abc', '2,A,,,,5'].join('\n'));
  assert.ok(bad.errors.some((e) => e.includes('not a number')));
  assert.ok(bad.errors.some((e) => e.includes('already on line')));
});

test('opening balances create customers and one balanced entry, once', async () => {
  const { db, owner } = await setup();
  const pre = await createCustomer(db, owner, { name: 'کارمند ب' });
  const id = await stageReceivables(db, owner, 'ar.csv', enc(GOOD), '2026-11-19');
  const s = (await receivablesSummary(db, id))!;
  assert.equal(s.rows.find((r) => r.name === 'کارمند ب')!.existing, pre);
  const r = await postReceivables(db, owner, id);
  assert.equal(r.created, 3);
  assert.equal(r.total, 2969);
  const list = await listCustomers(db, owner);
  assert.equal(list.length, 4);
  assert.equal(list[0].balance, 2330);
  assert.equal((await getCustomer(db, owner, pre))!.balance, 1139);
  assert.equal(list.find((c) => c.name === 'مشتری ج')!.balance, -500);
  assert.equal((await listCustomers(db, owner, { owing: true })).length, 2);
  assert.equal((await listCustomers(db, owner, { q: '0700' })).length, 1);
  const st = await customerStatement(db, owner, pre);
  assert.equal(st.length, 1);
  assert.equal(st[0].balance, 1139);
  const tb = await trialBalance(db);
  assert.equal(tb.totalDebit, tb.totalCredit);
  await assert.rejects(postReceivables(db, owner, id), /already/);
  const again = await stageReceivables(db, owner, 'ar2.csv', enc(GOOD), '2026-11-19');
  await assert.rejects(postReceivables(db, owner, again), /already been saved once/);
});
