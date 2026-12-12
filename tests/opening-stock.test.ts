import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sqliteWithSchema } from '../src/lib/db/sqlite.ts';
import { seed } from '../src/lib/core/seed.ts';
import { createUser, type User } from '../src/lib/core/auth.ts';
import { checkOpeningStock, openingStockSummary, postOpeningStock, stageOpeningStock } from '../src/lib/core/opening-stock.ts';
import { onHand, stockValue, checkIntegrity } from '../src/lib/core/inventory.ts';
import { trialBalance } from '../src/lib/core/ledger.ts';
import { createProduct } from '../src/lib/core/products.ts';

const HEAD = 'code,stock_name,product,pcs_per_carton,qty,cost_pkr,sale_afn';
// Made-up list (not real data).
const GOOD = [HEAD, '1012,Serum A,SERUM A,72,100,400,130', ',Cream B,CREAM B,144,50,200.5,90', ',Old item,OLD ITEM,72,0,0,60'].join('\n');
const enc = (s: string) => new TextEncoder().encode(s);

async function setup() {
  const db = sqliteWithSchema();
  await seed(db);
  const id = await createUser(db, { name: 'Owner', email: 'o@gv.af', password: 'Owner#2026pass', user_type: 'owner' });
  return { db, owner: (await db.one<User>('SELECT * FROM users WHERE id = ?', [id]))! };
}

test('stock list check finds bad and duplicate lines', () => {
  assert.deepEqual(checkOpeningStock(GOOD).errors, []);
  assert.equal(checkOpeningStock(GOOD).totalQty, 150);
  const bad = checkOpeningStock([HEAD, ',A,A,1,5.5,10,1', ',A,A,1,2,0,1', 'x'].join('\n'));
  assert.ok(bad.errors.some((e) => e.includes('whole number')));
  assert.ok(bad.errors.some((e) => e.includes('already on line')));
  assert.ok(checkOpeningStock('a,b\n1,2').errors[0].startsWith('Missing columns'));
});

test('opening stock: prices, stock, batch and one balanced journal entry; only once', async () => {
  const { db, owner } = await setup();
  const existing = await createProduct(db, owner, { sku: 'BC-001', name: 'SERUM A' });
  const id = await stageOpeningStock(db, owner, 'stock.csv', enc(GOOD), '2026-11-19');
  const s = (await openingStockSummary(db, id))!;
  assert.equal(s.status, 'validated');
  assert.equal(s.rows.filter((r) => !r.exists).length, 2);
  const r = await postOpeningStock(db, owner, id, 245);
  assert.equal(r.created, 2);
  assert.equal(r.qty, 150);
  // 100 × 400 × 0.245 + 50 × 200.5 × 0.245 = 9800 + 2456.125
  assert.equal(r.value, 12256.13);
  assert.equal(await onHand(db, existing), 100);
  assert.ok(Math.abs((await stockValue(db)) - 12256.125) < 0.01);
  assert.deepEqual(await checkIntegrity(db), []);
  const p = (await db.one<{ purchase_price: string; retail_price: string; distributor_price: string }>('SELECT purchase_price, retail_price, distributor_price FROM products WHERE id = ?', [existing]))!;
  assert.equal(Number(p.purchase_price), 98);
  assert.equal(Number(p.retail_price), 130);
  assert.equal(Number(p.distributor_price), 130);
  const old = (await db.one<{ retail_price: string }>("SELECT retail_price FROM products WHERE name = 'OLD ITEM'"))!;
  assert.equal(Number(old.retail_price), 60);
  const tb = await trialBalance(db);
  assert.equal(tb.totalDebit, tb.totalCredit);
  assert.equal(tb.rows.find((x) => x.code === '1300')!.debit, 12256.13);
  await assert.rejects(postOpeningStock(db, owner, id, 245), /already/);
  const again = await stageOpeningStock(db, owner, 'stock2.csv', enc(GOOD), '2026-11-19');
  await assert.rejects(postOpeningStock(db, owner, again, 245), /already been saved once/);
});

test('a file with errors cannot be posted', async () => {
  const { db, owner } = await setup();
  const id = await stageOpeningStock(db, owner, 'bad.csv', enc([HEAD, ',A,A,1,3,0,1'].join('\n')), '2026-11-19');
  await assert.rejects(postOpeningStock(db, owner, id, 245), /errors/);
});
