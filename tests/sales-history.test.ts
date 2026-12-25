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
