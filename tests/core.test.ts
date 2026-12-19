// Run: npm test   (uses Node's built-in test runner and an in-memory SQLite copy of the schema)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sqliteWithSchema } from '../src/lib/db/sqlite.ts';
import { insert } from '../src/lib/db/types.ts';
import { seed } from '../src/lib/core/seed.ts';
import { createUser, login, userFromToken, permissionsFor, can, requirePermission, setUserAccess, setUserStatus, changePassword, type User } from '../src/lib/core/auth.ts';
import { postJournal, reverseJournal, balance, partyBalance, trialBalance } from '../src/lib/core/ledger.ts';
import { upsertBatch, move, issueFEFO, relocate, pickFEFO, onHand, stockValue, checkIntegrity, warehouseByCode } from '../src/lib/core/inventory.ts';
import { nextNumber } from '../src/lib/core/numbering.ts';
import { amt } from '../src/lib/core/util.ts';
import { PERMISSIONS } from '../src/lib/core/catalog.ts';

async function setup() {
  const db = sqliteWithSchema();
  await seed(db);
  const ownerId = await createUser(db, { name: 'Owner', email: 'owner@greenview.pk', password: 'Owner#2026pass', user_type: 'owner' });
  const owner = (await db.one<User>('SELECT * FROM users WHERE id = ?', [ownerId]))!;
  return { db, owner };
}

async function addProduct(db: any, sku: string) {
  return insert(db, 'products', { sku, name: `Product ${sku}`, purchase_price: 100, retail_price: 180, distributor_price: 140, status: 'active', created_at: '2026-12-01 10:00:00' });
}

async function addDistributor(db: any, code: string) {
  const id = await insert(db, 'distributors', { code, name: `Distributor ${code}`, status: 'active', credit_limit: 500000 });
  const wh = await insert(db, 'warehouses', { code: `D-${code}`, name: `Stock at ${code}`, kind: 'distributor', distributor_id: id, is_sellable: 1, is_active: 1 });
  return { id, wh };
}

// ───────── Schema & seed ─────────

test('schema builds and seed data loads, and seeding twice changes nothing', async () => {
  const { db } = await setup();
  const count = async (t: string) => Number((await db.one<{ n: number }>(`SELECT COUNT(*) AS n FROM ${t}`))!.n);
  const before = { p: await count('permissions'), a: await count('accounts'), c: await count('cities'), r: await count('roles') };
  assert.equal(before.p, PERMISSIONS.length);
  assert.ok(before.a >= 30);
  assert.equal(await count('provinces'), 34);
  await seed(db);
  assert.deepEqual({ p: await count('permissions'), a: await count('accounts'), c: await count('cities'), r: await count('roles') }, before);
  const s = await db.one<{ value: string }>("SELECT value FROM settings WHERE key_name = 'company_name'");
  assert.equal(s!.value, 'Green View Trading Ltd');
  assert.ok(await db.one("SELECT id FROM suppliers WHERE code = 'BIOCOS'"));
});

test('switch to Afghanistan: unused Pakistani regions removed, used ones kept, currency and time zone moved', async () => {
  const { db } = await setup();
  const pk = await insert(db, 'provinces', { name: 'Punjab', name_ur: 'x' });
  const lhr = await insert(db, 'cities', { province_id: pk, name: 'Lahore' });
  await insert(db, 'cities', { province_id: pk, name: 'Multan' });
  const sd = await insert(db, 'provinces', { name: 'Sindh', name_ur: 'x' });
  await insert(db, 'cities', { province_id: sd, name: 'Karachi' });
  await insert(db, 'distributors', { code: 'OLD', name: 'Old', status: 'active', city_id: lhr, province_id: pk });
  await db.run("UPDATE settings SET value = 'PKR' WHERE key_name = 'currency'");
  await db.run("UPDATE settings SET value = 'Asia/Karachi' WHERE key_name = 'timezone'");
  await seed(db);
  const names = (await db.all<{ name: string }>('SELECT name FROM cities WHERE province_id IN (?, ?)', [pk, sd])).map((r) => r.name);
  assert.deepEqual(names, ['Lahore'], 'only the city a distributor uses is kept');
  assert.ok(await db.one('SELECT id FROM provinces WHERE id = ?', [pk]));
  assert.equal(await db.one('SELECT id FROM provinces WHERE id = ?', [sd]), null);
  assert.equal((await db.one<{ value: string }>("SELECT value FROM settings WHERE key_name = 'currency'"))!.value, 'AFN');
  assert.equal((await db.one<{ value: string }>("SELECT value FROM settings WHERE key_name = 'timezone'"))!.value, 'Asia/Kabul');
  assert.ok(await db.one("SELECT c.id FROM cities c JOIN provinces p ON p.id = c.province_id WHERE p.name = 'Herat' AND c.name = 'Herat'"));
});

test('document numbers are sequential and never repeat', async () => {
  const { db } = await setup();
  assert.equal(await nextNumber(db, 'sales_invoice'), 'SI-00001');
  assert.equal(await nextNumber(db, 'sales_invoice'), 'SI-00002');
  assert.equal(await nextNumber(db, 'receipt'), 'RV-00001');
});

test('Afghani amounts use thousands grouping', () => {
  assert.equal(amt(1234567.5), 'AFN 1,234,567.50');
  assert.equal(amt(-850), '-AFN 850.00');
  assert.equal(amt(100000, false), '100,000.00');
});

// ───────── Authentication ─────────

test('only one owner account can exist', async () => {
  const { db } = await setup();
  await assert.rejects(createUser(db, { name: 'Second', email: 'x@y.pk', password: 'abcdefgh1', user_type: 'owner' }), /only one owner/);
});

test('login works with correct password, fails with wrong one, and locks after 5 failures', async () => {
  const { db } = await setup();
  const ok = await login(db, 'OWNER@greenview.pk', 'Owner#2026pass', '1.1.1.1');
  assert.equal(ok.ok, true);
  if (ok.ok) assert.equal((await userFromToken(db, ok.token))!.email, 'owner@greenview.pk');
  for (let i = 0; i < 5; i++) assert.equal((await login(db, 'owner@greenview.pk', 'wrong', '2.2.2.2')).ok, false);
  const locked = await login(db, 'owner@greenview.pk', 'Owner#2026pass', '2.2.2.2');
  assert.equal(locked.ok, false);
  if (!locked.ok) assert.match(locked.error, /Too many/);
});

test('passwords are hashed, short passwords rejected, password change signs user out', async () => {
  const { db, owner } = await setup();
  const row = await db.one<{ password_hash: string }>('SELECT password_hash FROM users WHERE id = ?', [owner.id]);
  assert.ok(row!.password_hash.startsWith('scrypt$') && !row!.password_hash.includes('Owner#2026pass'));
  await assert.rejects(createUser(db, { name: 'A', phone: '03001234567', password: 'short', user_type: 'employee' }), /at least 8/);
  const s = await login(db, 'owner@greenview.pk', 'Owner#2026pass', '3.3.3.3');
  assert.ok(s.ok);
  await changePassword(db, owner.id, 'NewPass#2026', owner.id);
  if (s.ok) assert.equal(await userFromToken(db, s.token), null);
  assert.equal((await login(db, 'owner@greenview.pk', 'NewPass#2026', '3.3.3.3')).ok, true);
});

test('suspended employee cannot sign in and existing sessions end', async () => {
  const { db, owner } = await setup();
  const id = await createUser(db, { name: 'Ali', phone: '03001112222', password: 'aliPass123', user_type: 'employee', roles: ['Salesperson'] });
  const s = await login(db, '03001112222', 'aliPass123', '4.4.4.4');
  assert.ok(s.ok);
  await setUserStatus(db, id, 'suspended', owner.id);
  if (s.ok) assert.equal(await userFromToken(db, s.token), null);
  const again = await login(db, '03001112222', 'aliPass123', '4.4.4.4');
  assert.equal(again.ok, false);
  await assert.rejects(setUserStatus(db, owner.id, 'suspended', owner.id), /owner account cannot/);
});

// ───────── Permissions ─────────

test('roles grant only their permissions; overrides add and remove individual rights', async () => {
  const { db, owner } = await setup();
  const id = await createUser(db, { name: 'Sara', email: 'sara@gv.pk', password: 'saraPass123', user_type: 'employee', roles: ['Storekeeper'] });
  let u = (await db.one<User>('SELECT * FROM users WHERE id = ?', [id]))!;
  assert.equal(await can(db, u, 'inventory.adjust'), true);
  assert.equal(await can(db, u, 'reports.profit'), false);
  assert.equal(await can(db, u, 'products.change_price'), false);
  await assert.rejects(requirePermission(db, u, 'accounts.view'), /do not have permission/);
  const denied = await db.one("SELECT id FROM activity_log WHERE action = 'access_denied' AND user_id = ?", [id]);
  assert.ok(denied, 'denied attempt is logged');

  await setUserAccess(db, owner, id, ['Storekeeper'], { 'reports.view': 'allow', 'inventory.adjust': 'deny' });
  u = (await db.one<User>('SELECT * FROM users WHERE id = ?', [id]))!;
  assert.equal(await can(db, u, 'reports.view'), true);
  assert.equal(await can(db, u, 'inventory.adjust'), false);
  assert.equal(await can(db, u, 'inventory.view'), true);
  assert.ok(await db.one("SELECT id FROM activity_log WHERE action = 'user.access_changed' AND subject_id = ?", [id]));
});

test('employee without users.manage cannot change anyone\'s access', async () => {
  const { db } = await setup();
  const a = await createUser(db, { name: 'Acc', email: 'acc@gv.pk', password: 'accPass123', user_type: 'employee', roles: ['Accountant'] });
  const b = await createUser(db, { name: 'B', email: 'b@gv.pk', password: 'bbbPass123', user_type: 'employee' });
  const acc = (await db.one<User>('SELECT * FROM users WHERE id = ?', [a]))!;
  await assert.rejects(setUserAccess(db, acc, b, ['Accountant'], { 'users.manage': 'allow' }), /do not have permission/);
});

test('distributor users only ever hold portal permissions; staff never hold portal permissions', async () => {
  const { db, owner } = await setup();
  const d = await addDistributor(db, 'LHR');
  const du = await createUser(db, { name: 'Lahore Dist', phone: '03210000001', password: 'distPass123', user_type: 'distributor', distributor_id: d.id });
  await setUserAccess(db, owner, du, ['Distributor', 'Accountant'], { 'reports.profit': 'allow' });
  const perms = await permissionsFor(db, du);
  assert.ok([...perms].every((p) => p.startsWith('portal.')), 'no head-office permission leaks to a distributor');
  assert.ok(perms.has('portal.stock'));
  const emp = await createUser(db, { name: 'Emp', email: 'emp@gv.pk', password: 'empPass123', user_type: 'employee', roles: ['Distributor'] });
  assert.equal((await permissionsFor(db, emp)).size, 0);
});

test('suspending a distributor blocks its users from signing in', async () => {
  const { db } = await setup();
  const d = await addDistributor(db, 'KHI');
  await createUser(db, { name: 'Karachi', phone: '03330000002', password: 'distPass123', user_type: 'distributor', distributor_id: d.id });
  assert.equal((await login(db, '03330000002', 'distPass123', '5.5.5.5')).ok, true);
  await db.run("UPDATE distributors SET status = 'suspended' WHERE id = ?", [d.id]);
  assert.equal((await login(db, '03330000002', 'distPass123', '5.5.5.5')).ok, false);
});

// ───────── Double-entry accounting ─────────

test('unbalanced, negative, group-account and missing-party entries are rejected', async () => {
  const { db, owner } = await setup();
  const base = { date: '2026-12-01', memo: 't', sourceType: 'manual', userId: owner.id };
  await assert.rejects(postJournal(db, { ...base, lines: [{ account: '1100', debit: 100 }, { account: '3100', credit: 99.99 }] }), /does not balance/);
  await assert.rejects(postJournal(db, { ...base, lines: [{ account: '1100', debit: -5 }, { account: '3100', credit: -5 }] }), /negative/);
  await assert.rejects(postJournal(db, { ...base, lines: [{ account: '1000', debit: 5 }, { account: '3100', credit: 5 }] }), /group account/);
  await assert.rejects(postJournal(db, { ...base, lines: [{ account: '1200', debit: 5 }, { account: '4100', credit: 5 }] }), /needs a customer/);
  await assert.rejects(postJournal(db, { ...base, date: '2026-02-30', lines: [{ account: '1100', debit: 5 }, { account: '3100', credit: 5 }] }), /Invalid/);
  assert.equal(Number((await db.one<{ n: number }>('SELECT COUNT(*) AS n FROM journal_entries'))!.n), 0, 'nothing was saved');
});

test('Biocos purchase on credit, part payment, and distributor advance give correct balances', async () => {
  const { db, owner } = await setup();
  const supplier = (await db.one<{ id: number }>("SELECT id FROM suppliers WHERE code = 'BIOCOS'"))!.id;
  const d = await addDistributor(db, 'MUL');
  const u = owner.id;
  // Owner puts in capital
  await postJournal(db, { date: '2026-12-01', memo: 'Capital', sourceType: 'manual', userId: u, lines: [{ account: '1110', debit: 2_000_000 }, { account: '3100', credit: 2_000_000 }] });
  // Purchase PKR 12,50,000 from Biocos on credit
  await postJournal(db, { date: '2026-12-02', memo: 'Purchase', sourceType: 'purchase_invoice', userId: u,
    lines: [{ account: '1300', debit: 1_250_000 }, { account: '2100', credit: 1_250_000, partyType: 'supplier', partyId: supplier }] });
  // Pay Biocos PKR 7,50,000
  await postJournal(db, { date: '2026-12-03', memo: 'Payment', sourceType: 'payment', userId: u,
    lines: [{ account: '2100', debit: 750_000, partyType: 'supplier', partyId: supplier }, { account: '1110', credit: 750_000 }] });
  // Distributor sends PKR 8,00,000 advance
  await postJournal(db, { date: '2026-12-04', memo: 'Advance', sourceType: 'receipt', userId: u,
    lines: [{ account: '1110', debit: 800_000 }, { account: '1210', credit: 800_000, partyType: 'distributor', partyId: d.id }] });
  // Distributor receives goods worth PKR 3,20,000 (cost 2,40,000)
  await postJournal(db, { date: '2026-12-05', memo: 'Goods received by distributor', sourceType: 'dispatch', userId: u,
    lines: [{ account: '1210', debit: 320_000, partyType: 'distributor', partyId: d.id }, { account: '4200', credit: 320_000 },
      { account: '5100', debit: 240_000 }, { account: '1300', credit: 240_000 }] });

  assert.equal(await partyBalance(db, 'supplier', supplier), -500_000, 'we still owe Biocos 5,00,000 (credit balance)');
  assert.equal(await partyBalance(db, 'distributor', d.id), -480_000, 'distributor has 4,80,000 advance left');
  assert.equal(await balance(db, '1110'), 2_050_000);
  assert.equal(await balance(db, '1300'), 1_010_000);
  const tb = await trialBalance(db);
  assert.equal(tb.totalDebit, tb.totalCredit, 'trial balance balances');
  // Gross profit = sales − COGS
  assert.equal(-(await balance(db, '4200')) - (await balance(db, '5100')), 80_000);
});

test('reversal keeps the original, posts a mirror entry, and cannot be repeated', async () => {
  const { db, owner } = await setup();
  const id = await postJournal(db, { date: '2026-12-01', memo: 'Wrong', sourceType: 'manual', userId: owner.id, lines: [{ account: '6120', debit: 50_000 }, { account: '1100', credit: 50_000 }] });
  await assert.rejects(reverseJournal(db, id, '  ', owner.id), /reason is required/);
  const rev = await reverseJournal(db, id, 'Entered twice', owner.id);
  assert.equal(await balance(db, '6120'), 0);
  const orig = await db.one<{ status: string; reversed_by_id: number }>('SELECT status, reversed_by_id FROM journal_entries WHERE id = ?', [id]);
  assert.equal(orig!.status, 'reversed');
  assert.equal(orig!.reversed_by_id, rev);
  await assert.rejects(reverseJournal(db, id, 'again', owner.id), /already reversed/);
  await assert.rejects(reverseJournal(db, rev, 'x', owner.id), /cannot itself be reversed/);
  assert.equal(Number((await db.one<{ n: number }>('SELECT COUNT(*) AS n FROM journal_entries'))!.n), 2, 'nothing deleted');
});

test('posting into a closed fiscal year is refused', async () => {
  const { db, owner } = await setup();
  await db.run("UPDATE fiscal_years SET is_closed = 1");
  const fy = await db.one<{ start_date: string }>('SELECT start_date FROM fiscal_years');
  await assert.rejects(postJournal(db, { date: fy!.start_date, memo: 'x', sourceType: 'manual', userId: owner.id, lines: [{ account: '1100', debit: 1 }, { account: '3100', credit: 1 }] }), /closed/);
});

// ───────── Inventory ─────────

test('FEFO picks the earliest-expiring batch, skips expired stock, and costs each batch separately', async () => {
  const { db, owner } = await setup();
  const p = await addProduct(db, 'BC-001');
  const main = await warehouseByCode(db, 'MAIN');
  const ctx = (type: string, refId: number) => ({ date: '2026-12-01', type, refType: 'test', refId, userId: owner.id });
  const late = await upsertBatch(db, { productId: p, batchNo: 'L-2028', expiryDate: '2028-06-30', unitCost: 110, qty: 50, receivedDate: '2026-11-01', userId: owner.id });
  await move(db, p, late, main, 50, 110, ctx('purchase', 1));
  const early = await upsertBatch(db, { productId: p, batchNo: 'E-2027', expiryDate: '2027-03-31', unitCost: 100, qty: 30, receivedDate: '2026-11-15', userId: owner.id });
  await move(db, p, early, main, 30, 100, ctx('purchase', 2));
  const expired = await upsertBatch(db, { productId: p, batchNo: 'X-2026', expiryDate: '2026-10-31', unitCost: 90, qty: 10, receivedDate: '2026-01-10', userId: owner.id });
  await move(db, p, expired, main, 10, 90, ctx('purchase', 3));

  const { allocations, cost } = await issueFEFO(db, p, main, 40, ctx('sale', 10));
  assert.deepEqual(allocations.map((a) => [a.batchNo, a.qty]), [['E-2027', 30], ['L-2028', 10]]);
  assert.equal(cost, 30 * 100 + 10 * 110);
  assert.equal(await onHand(db, p, main), 50, '40 left in L-2028 + 10 expired');
  await assert.rejects(issueFEFO(db, p, main, 41, ctx('sale', 11)), /available 40/);
  assert.deepEqual(await checkIntegrity(db), []);
});

test('stock cannot go negative unless explicitly authorised', async () => {
  const { db, owner } = await setup();
  const p = await addProduct(db, 'BC-002');
  const main = await warehouseByCode(db, 'MAIN');
  const b = await upsertBatch(db, { productId: p, batchNo: 'B1', unitCost: 50, qty: 5, receivedDate: '2026-12-01', userId: owner.id });
  await move(db, p, b, main, 5, 50, { date: '2026-12-01', type: 'purchase', refType: 't', refId: 1, userId: owner.id });
  await assert.rejects(move(db, p, b, main, -6, 50, { date: '2026-12-02', type: 'adjust', refType: 't', refId: 2, userId: owner.id }), /Not enough stock/);
  await move(db, p, b, main, -6, 50, { date: '2026-12-02', type: 'adjust', refType: 't', refId: 3, userId: owner.id, allowNegative: true });
  assert.equal(await onHand(db, p, main), -1);
  assert.deepEqual(await checkIntegrity(db), []);
});

test('distributor dispatch: central stock drops at dispatch, distributor stock rises only on receipt', async () => {
  const { db, owner } = await setup();
  const p = await addProduct(db, 'BC-003');
  const main = await warehouseByCode(db, 'MAIN');
  const transit = await warehouseByCode(db, 'TRANSIT');
  const d = await addDistributor(db, 'QTA');
  const b = await upsertBatch(db, { productId: p, batchNo: 'Q1', expiryDate: '2027-12-31', unitCost: 120, qty: 100, receivedDate: '2026-12-01', userId: owner.id });
  await move(db, p, b, main, 100, 120, { date: '2026-12-01', type: 'purchase', refType: 't', refId: 1, userId: owner.id });

  const c = (type: string) => ({ date: '2026-12-05', type, refType: 'dispatch', refId: 7, userId: owner.id });
  const alloc = await pickFEFO(db, p, main, 60, '2026-12-05');
  await relocate(db, p, alloc, main, transit, c('dispatch_out'), c('transit_in'));
  assert.equal(await onHand(db, p, main), 40);
  assert.equal(await onHand(db, p, d.wh), 0, 'not received yet');
  assert.equal(await onHand(db, p, transit), 60);

  await relocate(db, p, alloc, transit, d.wh, c('transit_out'), c('distributor_in'));
  assert.equal(await onHand(db, p, transit), 0);
  assert.equal(await onHand(db, p, d.wh), 60);
  assert.equal(await stockValue(db), 40 * 120, 'own stock value excludes stock now at the distributor');
  assert.deepEqual(await checkIntegrity(db), []);
});

test('receiving the same batch twice averages its cost; conflicting expiry is refused', async () => {
  const { db, owner } = await setup();
  const p = await addProduct(db, 'BC-004');
  const main = await warehouseByCode(db, 'MAIN');
  const b1 = await upsertBatch(db, { productId: p, batchNo: 'S1', expiryDate: '2027-06-30', unitCost: 100, qty: 10, receivedDate: '2026-12-01', userId: owner.id });
  await move(db, p, b1, main, 10, 100, { date: '2026-12-01', type: 'purchase', refType: 't', refId: 1, userId: owner.id });
  const b2 = await upsertBatch(db, { productId: p, batchNo: 'S1', expiryDate: '2027-06-30', unitCost: 130, qty: 30, receivedDate: '2026-12-02', userId: owner.id });
  assert.equal(b1, b2);
  const cost = Number((await db.one<{ unit_cost: string }>('SELECT unit_cost FROM batches WHERE id = ?', [b1]))!.unit_cost);
  assert.equal(cost, 122.5);
  await assert.rejects(upsertBatch(db, { productId: p, batchNo: 'S1', expiryDate: '2028-01-01', unitCost: 100, qty: 1, receivedDate: '2026-12-03', userId: owner.id }), /already exists with expiry/);
});

test('dashboard figures come straight from the ledger and stock records', async () => {
  const { dashboardFigures } = await import('../src/lib/core/dashboard.ts');
  const { todayLocal } = await import('../src/lib/core/util.ts');
  const { db, owner } = await setup();
  const today = todayLocal();
  const p = await addProduct(db, 'BC-010');
  const main = await warehouseByCode(db, 'MAIN');
  const b = await upsertBatch(db, { productId: p, batchNo: 'D1', unitCost: 200, qty: 10, receivedDate: today, userId: owner.id });
  await move(db, p, b, main, 10, 200, { date: today, type: 'purchase', refType: 't', refId: 1, userId: owner.id });
  await postJournal(db, { date: today, memo: 'sale', sourceType: 'manual', userId: owner.id, lines: [{ account: '1100', debit: 900 }, { account: '4100', credit: 900 }, { account: '5100', debit: 600 }, { account: '1300', credit: 600 }] });
  await postJournal(db, { date: today, memo: 'rent', sourceType: 'manual', userId: owner.id, lines: [{ account: '6120', debit: 250 }, { account: '1100', credit: 250 }] });
  const f = await dashboardFigures(db);
  assert.equal(f.stockValue, 2000);
  assert.equal(f.cashBank, 650);
  assert.equal(f.salesMonth, 900);
  assert.equal(f.grossProfitMonth, 300);
  assert.equal(f.expensesMonth, 250);
});


test('sales trend fills every day and top products rank confirmed sales by quantity', async () => {
  const { salesTrend, topProducts } = await import('../src/lib/core/dashboard.ts');
  const { db, owner } = await setup();
  const today = '2026-12-12';
  await postJournal(db, { date: '2026-12-10', memo: 's', sourceType: 'manual', userId: owner.id, lines: [{ account: '1100', debit: 1000 }, { account: '4100', credit: 1000 }] });
  await postJournal(db, { date: '2026-12-12', memo: 's', sourceType: 'manual', userId: owner.id, lines: [{ account: '1100', debit: 500 }, { account: '4100', credit: 500 }] });
  await postJournal(db, { date: '2026-12-12', memo: 'ret', sourceType: 'manual', userId: owner.id, lines: [{ account: '4300', debit: 200 }, { account: '1100', credit: 200 }] });
  const trend = await salesTrend(db, 7, today);
  assert.equal(trend.length, 7);
  assert.equal(trend[0].date, '2026-12-06');
  assert.deepEqual(trend.slice(-3).map((d) => d.amount), [1000, 0, 300]);

  const p1 = await addProduct(db, 'TP-1');
  const p2 = await addProduct(db, 'TP-2');
  const main = await warehouseByCode(db, 'MAIN');
  const inv = (no: string, status: string) => insert(db, 'sales_invoices', { invoice_no: no, invoice_date: '2026-12-05', warehouse_id: main, status, total: 0 });
  const a = await inv('SI-A', 'confirmed');
  const b = await inv('SI-B', 'draft');
  await insert(db, 'sales_invoice_items', { sales_invoice_id: a, product_id: p1, quantity: 5 });
  await insert(db, 'sales_invoice_items', { sales_invoice_id: a, product_id: p2, quantity: 9 });
  await insert(db, 'sales_invoice_items', { sales_invoice_id: b, product_id: p1, quantity: 50 });
  const top = await topProducts(db, 3, today);
  assert.deepEqual(top.map((t) => [t.name, t.qty]), [['Product TP-2', 9], ['Product TP-1', 5]], 'drafts are ignored');
});

test('needs-attention counts: low stock, batches near expiry, waiting distributor orders', async () => {
  const { attention } = await import('../src/lib/core/dashboard.ts');
  const { db, owner } = await setup();
  const main = await warehouseByCode(db, 'MAIN');
  const p1 = await addProduct(db, 'AT-1');
  const p2 = await addProduct(db, 'AT-2');
  await db.run('UPDATE products SET min_stock = 20 WHERE id IN (?, ?)', [p1, p2]);
  const b1 = await upsertBatch(db, { productId: p1, batchNo: 'NEAR', expiryDate: '2027-01-15', unitCost: 10, qty: 5, receivedDate: '2026-12-01', userId: owner.id });
  await move(db, p1, b1, main, 5, 10, { date: '2026-12-01', type: 'purchase', refType: 't', refId: 1, userId: owner.id });
  const b2 = await upsertBatch(db, { productId: p2, batchNo: 'FAR', expiryDate: '2028-01-01', unitCost: 10, qty: 50, receivedDate: '2026-12-01', userId: owner.id });
  await move(db, p2, b2, main, 50, 10, { date: '2026-12-01', type: 'purchase', refType: 't', refId: 2, userId: owner.id });
  const d = await addDistributor(db, 'ATT');
  await insert(db, 'distributor_orders', { order_no: 'DO-1', distributor_id: d.id, order_date: '2026-12-10', status: 'submitted' });
  await insert(db, 'distributor_orders', { order_no: 'DO-2', distributor_id: d.id, order_date: '2026-12-10', status: 'dispatched' });
  const a = await attention(db, '2026-12-12');
  assert.deepEqual(a, { lowStock: 1, expiring: 1, expiryDays: 90, pendingOrders: 1 });
});

test('a failure in the middle of a transaction leaves no partial stock or ledger changes', async () => {
  const { db, owner } = await setup();
  const p = await addProduct(db, 'BC-005');
  const main = await warehouseByCode(db, 'MAIN');
  const b = await upsertBatch(db, { productId: p, batchNo: 'T1', unitCost: 10, qty: 5, receivedDate: '2026-12-01', userId: owner.id });
  await assert.rejects(db.tx(async (tx) => {
    await move(tx, p, b, main, 5, 10, { date: '2026-12-01', type: 'purchase', refType: 't', refId: 1, userId: owner.id });
    await postJournal(tx, { date: '2026-12-01', memo: 'x', sourceType: 'manual', userId: owner.id, lines: [{ account: '1300', debit: 50 }, { account: '2100', credit: 49 }] });
  }), /does not balance/);
  assert.equal(await onHand(db, p, main), 0);
  assert.equal(Number((await db.one<{ n: number }>('SELECT COUNT(*) AS n FROM stock_movements'))!.n), 0);
});

test('dashboard details: stock by product, cash lines with running balance', async () => {
  const { sqliteWithSchema } = await import('../src/lib/db/sqlite.ts');
  const { seed } = await import('../src/lib/core/seed.ts');
  const { createUser } = await import('../src/lib/core/auth.ts');
  const { postJournal } = await import('../src/lib/core/ledger.ts');
  const { accountLines, stockByProduct, distributorBalances, profitByMonth, expensesByAccount } = await import('../src/lib/core/dashboard.ts');
  const db = sqliteWithSchema();
  await seed(db);
  const uid = await createUser(db, { name: 'O', email: 'o@gv.af', password: 'Owner#2026pass', user_type: 'owner' });
  await postJournal(db, { date: '2026-12-01', memo: 'Capital in', sourceType: 'manual', sourceId: 1, userId: uid, lines: [{ account: '1100', debit: 500 }, { account: '3100', credit: 500 }] });
  await postJournal(db, { date: '2026-12-02', memo: 'Rent', sourceType: 'manual', sourceId: 2, userId: uid, lines: [{ account: '6120', debit: 200 }, { account: '1100', credit: 200 }] });
  const lines = await accountLines(db, ['1100', '1110']);
  assert.equal(lines.length, 2);
  assert.equal(lines[1].balance, 300);
  assert.deepEqual(await stockByProduct(db), []);
  assert.deepEqual(await distributorBalances(db), []);
  assert.equal((await profitByMonth(db, 2, '2026-12-19')).length, 2);
  const ex = await expensesByAccount(db, '2026-12-01', '2026-12-31');
  assert.equal(ex[0].amount, 200);
});
