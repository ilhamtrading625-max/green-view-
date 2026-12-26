import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkSalesHistory } from '../src/lib/core/sales-history.ts';

// Made-up numbers in the same layout as the old system's summary.
const FILE = ['Total sales: 1 Hamal 1400 – 1 Hamal 1401,,,,', 'Product / پروڈکٹ,Units / تعداد,Sales AFN / فروخت,Avg price AFN / اوسط قیمت,Share / حصہ',
  '⭐ ٹاپ 10 / Top 10,"1,000","10,000.0",10,80%', 'Cream A,"1,000","10,000.0",10,80%', '"درمیانی فروخت / Medium sales (100,000+ AFN)",50,"2,500",50,20%',
  'Soap B,50,"2,500.0",50,20%', 'Total / مجموعہ,"1,050","12,500.0",11.9,100.0%'].join('\n');

test('old-system sales summary: group rows skipped, totals checked', () => {
  const c = checkSalesHistory(FILE);
  assert.deepEqual(c.errors, []);
  assert.equal(c.period, '1 Hamal 1400 – 1 Hamal 1401');
  assert.deepEqual(c.rows.map((r) => r.name), ['Cream A', 'Soap B']);
  assert.equal(c.total, 12500);
  const bad = checkSalesHistory(FILE.replace('"12,500.0"', '"99,999"'));
  assert.ok(bad.errors.some((e) => e.includes('file total')));
});

import { sqliteWithSchema } from '../src/lib/db/sqlite.ts';
import { seed } from '../src/lib/core/seed.ts';
import { createUser, type User } from '../src/lib/core/auth.ts';
import { createProduct } from '../src/lib/core/products.ts';
import { move, upsertBatch, warehouseByCode } from '../src/lib/core/inventory.ts';
import { periodMonths, reorderPlan, saveSalesHistory, salesHistoryPeriods } from '../src/lib/core/sales-history.ts';

test('period length in solar months', () => {
  assert.equal(periodMonths('3 Jadi 1402 – 3 Jadi 1405'), 36);
  assert.equal(periodMonths('28 Aqrab 1404 – 28 Aqrab 1405 (one year)'), 12);
  assert.equal(periodMonths('no dates'), null);
});

test('two periods kept; order plan from the linked one', async () => {
  const db = sqliteWithSchema(); await seed(db);
  const uid = await createUser(db, { name: 'O', email: 'o@x.af', password: 'Owner#2026pass', user_type: 'owner' });
  const u = (await db.one<User>('SELECT * FROM users WHERE id = ?', [uid]))!;
  const pid = await createProduct(db, u, { sku: 'CA', name: 'CREAM A' });
  const b = await upsertBatch(db, { productId: pid, batchNo: 'X', expiryDate: null, unitCost: 10, qty: 30, receivedDate: '2026-01-01', userId: uid });
  await move(db, pid, b, await warehouseByCode(db, 'MAIN'), 30, 10, { date: '2026-01-01', type: 'opening', refType: 't', refId: 1, userId: uid });
  const enc = (s: string) => new TextEncoder().encode(s);
  await saveSalesHistory(db, u, 'a.csv', enc(FILE));
  const year = FILE.replace('1 Hamal 1400 – 1 Hamal 1401', '1 Hamal 1401 – 1 Hamal 1402').replace('Share / حصہ', 'Share / حصہ,System product')
    .replace('Cream A,"1,000","10,000.0",10,80%', 'Cream A,"1,200","10,000.0",10,80%,CREAM A').replace('Total / مجموعہ,"1,050"', 'Total / مجموعہ,"1,250"');
  await saveSalesHistory(db, u, 'b.csv', enc(year));
  await saveSalesHistory(db, u, 'b.csv', enc(year));
  assert.equal((await salesHistoryPeriods(db)).length, 2);
  const plan = (await reorderPlan(db, 3))!;
  assert.equal(plan.rows.length, 1);
  assert.equal(plan.rows[0].perMonth, 100);
  assert.equal(plan.rows[0].monthsLeft, 0.3);
  assert.equal(plan.rows[0].order, 270);
});
