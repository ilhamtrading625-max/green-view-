import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sqliteWithSchema } from '../src/lib/db/sqlite.ts';
import { seed } from '../src/lib/core/seed.ts';
import { createUser, type User } from '../src/lib/core/auth.ts';
import { createProduct } from '../src/lib/core/products.ts';
import { createCustomer, listCustomers } from '../src/lib/core/customers.ts';
import { move, upsertBatch, warehouseByCode, onHand } from '../src/lib/core/inventory.ts';
import { createReturn, createSale, getSale, listSales, saleText } from '../src/lib/core/sales.ts';
import { addExpense, expenseCategories, expenseLines } from '../src/lib/core/expenses.ts';
import { trialBalance } from '../src/lib/core/ledger.ts';

async function setup() {
  const db = sqliteWithSchema();
  await seed(db);
  const uid = await createUser(db, { name: 'Owner', email: 'o@gv.af', password: 'Owner#2026pass', user_type: 'owner' });
  const owner = (await db.one<User>('SELECT * FROM users WHERE id = ?', [uid]))!;
  const pid = await createProduct(db, owner, { sku: 'T-1', name: 'TEST CREAM', retail_price: 100 });
  const wh = await warehouseByCode(db, 'MAIN');
  // Two batches: the one that expires first must go first.
  const late = await upsertBatch(db, { productId: pid, batchNo: 'LATE', expiryDate: '2029-01-01', unitCost: 50, qty: 10, receivedDate: '2026-01-01', userId: uid });
  const early = await upsertBatch(db, { productId: pid, batchNo: 'EARLY', expiryDate: '2028-01-01', unitCost: 40, qty: 5, receivedDate: '2026-01-01', userId: uid });
  await move(db, pid, late, wh, 10, 50, { date: '2026-01-01', type: 'opening', refType: 't', refId: 1, userId: uid });
  await move(db, pid, early, wh, 5, 40, { date: '2026-01-01', type: 'opening', refType: 't', refId: 1, userId: uid });
  return { db, owner, pid, wh };
}
const bal = async (db: any, code: string) => { const r = (await trialBalance(db)).rows.find((x) => x.code === code); return r ? r.debit - r.credit : 0; };

test('part-paid sale: FEFO batches, cost, money split, balanced books', async () => {
  const { db, owner, pid, wh } = await setup();
  const cid = await createCustomer(db, owner, { name: 'دوکان الف', phone: '0700000001' });
  const id = await createSale(db, owner, { date: '2026-12-20', customerId: cid, items: [{ productId: pid, qty: 7, price: 100 }], discount: 50, paid: 400 });
  const s = (await getSale(db, owner, id))!;
  assert.equal(s.subtotal, 700); assert.equal(s.total, 650); assert.equal(s.paid, 400); assert.equal(s.unpaid, 250);
  assert.equal(s.cost, 5 * 40 + 2 * 50);
  assert.deepEqual(s.items.map((i) => [i.batchNo, i.qty]), [['EARLY', 5], ['LATE', 2]]);
  assert.equal(await onHand(db, pid, wh), 8);
  const tb = await trialBalance(db);
  assert.equal(tb.totalDebit, tb.totalCredit);
  assert.equal(await bal(db, '1100'), 400);
  assert.equal(await bal(db, '4100'), -700);
  assert.equal(await bal(db, '4310'), 50);
  assert.equal(await bal(db, '5100'), 300);
  assert.equal((await listCustomers(db, owner)).find((c) => c.id === cid)!.balance, 250);
  assert.match(saleText(s, 'GV'), /To pay: AFN 650/);
  assert.equal((await listSales(db, owner)).length, 1);
});

test('rules: credit needs a customer, stock limit, return limits', async () => {
  const { db, owner, pid, wh } = await setup();
  await assert.rejects(createSale(db, owner, { date: '2026-12-20', items: [{ productId: pid, qty: 1, price: 100 }], paid: 0 }), /Choose the customer/);
  await assert.rejects(createSale(db, owner, { date: '2026-12-20', items: [{ productId: pid, qty: 99, price: 100 }], paid: 9900 }), /Not enough/);
  const id = await createSale(db, owner, { date: '2026-12-20', items: [{ productId: pid, qty: 3, price: 100 }], paid: 300 });
  const s = (await getSale(db, owner, id))!;
  await assert.rejects(createReturn(db, owner, id, { date: '2026-12-21', items: [{ itemId: s.items[0].id, qty: 1 }], refund: 0 }), /full amount in cash/);
  await createReturn(db, owner, id, { date: '2026-12-21', items: [{ itemId: s.items[0].id, qty: 2 }], refund: 200 });
  assert.equal(await onHand(db, pid, wh), 14);
  const after = (await getSale(db, owner, id))!;
  assert.equal(after.items[0].returned, 2);
  assert.equal(after.returnedTotal, 200);
  await assert.rejects(createReturn(db, owner, id, { date: '2026-12-21', items: [{ itemId: s.items[0].id, qty: 2 }], refund: 200 }), /Only 1/);
  assert.equal(await bal(db, '1100'), 100);
  const tb = await trialBalance(db);
  assert.equal(tb.totalDebit, tb.totalCredit);
});

test('expenses: daily entry posts to its head and the list shows it', async () => {
  const { db, owner } = await setup();
  const meals = (await expenseCategories(db)).find((c) => c.code === '6200')!;
  await addExpense(db, owner, { date: '2026-12-20', categoryId: meals.id, amount: 350, description: 'نان چاشت' });
  await assert.rejects(addExpense(db, owner, { date: '2026-12-20', categoryId: meals.id, amount: 0, description: 'x' }), /amount/);
  assert.equal(await bal(db, '6200'), 350);
  assert.equal(await bal(db, '1100'), -350);
  const lines = await expenseLines(db, '2026-12-01', '2026-12-31');
  assert.equal(lines.length, 1);
  assert.equal(lines[0].amount, 350);
});

test('business summary: month figures and position', async () => {
  const { db, owner, pid } = await setup();
  const { businessSummary } = await import('../src/lib/core/dashboard.ts');
  await createSale(db, owner, { date: '2026-12-10', items: [{ productId: pid, qty: 2, price: 100 }], paid: 200 });
  const meals = (await expenseCategories(db)).find((c) => c.code === '6200')!;
  await addExpense(db, owner, { date: '2026-12-11', categoryId: meals.id, amount: 30, description: 'lunch' });
  const s = await businessSummary(db, null, '2026-12-26');
  assert.equal(s.thisMonth.sales, 200);
  assert.equal(s.thisMonth.cogs, 80);
  assert.equal(s.thisMonth.expenses, 30);
  assert.equal(s.thisMonth.net, 90);
  assert.equal(s.lastToDate.sales, 0);
  assert.equal(s.period.sameDay, '2026-11-26');
  assert.equal(s.months.length, 6);
  assert.equal(s.position.cash, 170);
  assert.equal(s.position.stock, 620);
  assert.equal(s.position.worth, s.position.have - s.position.owe);
});
