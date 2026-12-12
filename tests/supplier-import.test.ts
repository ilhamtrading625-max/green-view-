import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sqliteWithSchema } from '../src/lib/db/sqlite.ts';
import { seed } from '../src/lib/core/seed.ts';
import { createUser, type User } from '../src/lib/core/auth.ts';
import { checkStatement, parseCsv, postStatement, stageStatement, stagedSummary, supplierHistory } from '../src/lib/core/supplier-import.ts';
import { supplierFx } from '../src/lib/core/fx.ts';
import { trialBalance } from '../src/lib/core/ledger.ts';

const HEAD = 'record,date,doc_no,doc_type,particulars,product,pcs_per_carton,cartons,qty_pcs,rate_pkr,amount_pkr,debit_pkr,credit_pkr,balance_pkr';
// Small made-up statement (not real data): invoice, receipt, credit note.
const GOOD = [HEAD,
  'DOC,2025-01-10,INV-1,Sale Invoice,"Bilty No: 12, by van",,,3,216,,,30000.00,0,30000.00',
  'LINE,2025-01-10,INV-1,Sale Invoice,FACE WASH,FACE WASH,72,2,144,125.00,18000.00,,,',
  'LINE,2025-01-10,INV-1,Sale Invoice,HAIR REMOVING CREAM ROSE,HAIR REMOVAL CREAM ROSE,72,1,72,160.00,12000.00,,,',
  'NOTE,2025-01-10,INV-1,Sale Invoice,Bilty file: photo.jpg,,,,,,,,,',
  'DOC,2025-02-01,RCPT-1,Receipt,REF 123 - Bank,,,,,,,0,10000.00,20000.00',
  'DOC,2025-03-01,CN-1,Credit Note,Rate revision,,,,,,,0,2000.00,18000.00',
  'LINE,2025-03-01,CN-1,Credit Note,INV-1 - 5%,,,,,,2000.40,,,',
].join('\n');

async function setup() {
  const db = sqliteWithSchema();
  await seed(db);
  const id = await createUser(db, { name: 'Owner', email: 'o@gv.af', password: 'Owner#2026pass', user_type: 'owner' });
  const owner = (await db.one<User>('SELECT * FROM users WHERE id = ?', [id]))!;
  const biocos = (await db.one<{ id: number }>("SELECT id FROM suppliers WHERE code = 'BIOCOS'"))!.id;
  return { db, owner, biocos };
}

test('CSV reader handles quotes, commas inside quotes and CRLF', () => {
  assert.deepEqual(parseCsv('a,"b, c","say ""hi"""\r\n1,2,3\r\n'), [['a', 'b, c', 'say "hi"'], ['1', '2', '3']]);
});

test('a correct statement passes; rounding note and price mismatch are warnings, not errors', () => {
  const c = checkStatement(GOOD);
  assert.deepEqual(c.errors, []);
  assert.equal(c.docs.length, 3);
  assert.equal(c.closing, 18000);
  assert.equal(c.opening, 0);
  assert.deepEqual(c.products, ['FACE WASH', 'HAIR REMOVAL CREAM ROSE']);
  assert.equal(c.warnings.length, 2, 'line 72 × 160 ≠ 12,000 and credit breakdown 0.40 off');
});

test('wrong balance, lines that do not add up, duplicates and bad dates are errors', () => {
  const bad = [HEAD,
    'DOC,2025-01-10,INV-1,Sale Invoice,x,,,1,72,,,1000.00,0,1000.00',
    'LINE,2025-01-10,INV-1,Sale Invoice,A,A,72,1,72,10.00,720.00,,,',
    'DOC,2025-01-11,INV-1,Sale Invoice,again,,,1,72,,,500.00,0,1500.00',
    'DOC,2025-02-30,R-1,Receipt,x,,,,,,,0,100.00,1400.00',
    'DOC,2025-03-01,R-2,Receipt,x,,,,,,,0,100.00,999.00',
  ].join('\n');
  const c = checkStatement(bad);
  assert.ok(c.errors.some((e) => /add up to 720.00/.test(e)));
  assert.ok(c.errors.some((e) => /appears twice/.test(e)));
  assert.ok(c.errors.some((e) => /invalid date/.test(e)));
  assert.ok(c.errors.some((e) => /balance should be 900.00/.test(e)));
  assert.ok(checkStatement('a,b\n1,2').errors[0].startsWith('Missing columns'));
});

test('import: preview first, then saved as history with products and opening balance in PKR', async () => {
  const { db, owner, biocos } = await setup();
  const batch = await stageStatement(db, owner, biocos, 'statement.csv', new TextEncoder().encode(GOOD));
  const s = (await stagedSummary(db, batch))!;
  assert.equal(s.status, 'validated');
  assert.equal(s.docs, 3);
  assert.deepEqual(s.newProducts, ['FACE WASH', 'HAIR REMOVAL CREAM ROSE']);
  assert.equal((await supplierHistory(db, biocos)).length, 0, 'nothing saved before confirming');

  const r = await postStatement(db, owner, batch, 250); // 1,000 PKR = 250 AFN
  assert.deepEqual(r, { saved: 3, skipped: 0, productsCreated: 2, openingPosted: true, closing: 18000 });
  const acct = await supplierFx(db, biocos);
  assert.equal(acct.owedFc, 18000);
  assert.equal(acct.owedBase, 4500);
  const hist = await supplierHistory(db, biocos);
  assert.equal(hist[2].doc_no, 'INV-1');
  assert.equal(hist[2].lines.length, 3);
  assert.equal(hist[2].lines[1].name, 'HAIR REMOVING CREAM ROSE', 'name kept exactly as Biocos printed it');
  const linked = await db.one<{ n: number }>('SELECT COUNT(*) AS n FROM supplier_doc_lines WHERE product_id IS NOT NULL');
  assert.equal(Number(linked!.n), 2);
  const tb = await trialBalance(db);
  assert.equal(tb.totalDebit, tb.totalCredit);
  const file = await db.one<{ size_bytes: number }>('SELECT size_bytes FROM import_files WHERE import_batch_id = ?', [batch]);
  assert.equal(Number(file!.size_bytes), GOOD.length, 'original file kept for audit');

  await assert.rejects(postStatement(db, owner, batch, 250), /already been imported/);
  // Same file again: every document is a duplicate, opening balance not posted twice.
  const again = await stageStatement(db, owner, biocos, 'statement.csv', new TextEncoder().encode(GOOD));
  assert.equal((await stagedSummary(db, again))!.duplicates, 3);
  const r2 = await postStatement(db, owner, again, 250);
  assert.deepEqual(r2, { saved: 0, skipped: 3, productsCreated: 0, openingPosted: false, closing: 18000 });
  assert.equal((await supplierFx(db, biocos)).owedFc, 18000);
});

test('a file with errors cannot be posted, and staff without import rights cannot upload', async () => {
  const { db, owner, biocos } = await setup();
  const bad = [HEAD, 'DOC,2025-01-10,X,Receipt,x,,,,,,,0,10.00,5.00', 'DOC,2025-01-11,Y,Receipt,x,,,,,,,0,10.00,0.00'].join('\n');
  const batch = await stageStatement(db, owner, biocos, 'bad.csv', new TextEncoder().encode(bad));
  assert.equal((await stagedSummary(db, batch))!.status, 'error');
  await assert.rejects(postStatement(db, owner, batch, 250), /has errors/);
  await assert.rejects(stageStatement(db, owner, biocos, 'x.pdf', new Uint8Array([1])), /\.csv/);
  const sid = await createUser(db, { name: 'S', email: 's@gv.af', password: 'storePass1', user_type: 'employee', roles: ['Storekeeper'] });
  const store = (await db.one<User>('SELECT * FROM users WHERE id = ?', [sid]))!;
  await assert.rejects(stageStatement(db, store, biocos, 'a.csv', new TextEncoder().encode(GOOD)), /do not have permission/);
});
