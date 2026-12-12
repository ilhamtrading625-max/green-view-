import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sqliteWithSchema } from '../src/lib/db/sqlite.ts';
import { seed } from '../src/lib/core/seed.ts';
import { createUser, setUserAccess, type User } from '../src/lib/core/auth.ts';
import {
  createProduct, updateProduct, setProductStatus, listProducts, createCategory, saveProductImage, readProductImage,
  publicProducts, publicCategories, priceHistory, ean13CheckDigit, isValidEan13, internalBarcode, barcodeSvg, slugify,
} from '../src/lib/core/products.ts';
import { getSettings, updateSettings, whatsappNumber, createInquiry } from '../src/lib/core/settings.ts';

async function setup() {
  const db = sqliteWithSchema();
  await seed(db);
  const ownerId = await createUser(db, { name: 'Owner', email: 'o@gv.pk', password: 'Owner#2026pass', user_type: 'owner' });
  const get = async (id: number) => (await db.one<User>('SELECT * FROM users WHERE id = ?', [id]))!;
  const owner = await get(ownerId);
  const sid = await createUser(db, { name: 'Store', email: 's@gv.pk', password: 'storePass1', user_type: 'employee', roles: ['Storekeeper'] });
  await setUserAccess(db, owner, sid, ['Storekeeper'], { 'products.create': 'allow', 'products.edit': 'allow' });
  return { db, owner, store: await get(sid) };
}

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 1, 2, 3]);

test('EAN-13 check digits, internal barcodes and SVG labels', () => {
  assert.equal(ean13CheckDigit('400638133393'), 1); // 4006381333931 is a well-known valid EAN-13
  assert.ok(isValidEan13('4006381333931'));
  assert.ok(!isValidEan13('4006381333932'));
  const code = internalBarcode(42);
  assert.equal(code.length, 13);
  assert.ok(code.startsWith('200000000042'));
  assert.ok(isValidEan13(code));
  const svg = barcodeSvg(code, 'Whitening <Cream>');
  assert.ok(svg.startsWith('<svg') && svg.includes('&lt;Cream&gt;') && !svg.includes('<Cream>'));
  assert.equal(slugify('Biocos Whitening Cream 30g!'), 'biocos-whitening-cream-30g');
});

test('owner creates a product with prices, barcode and price history', async () => {
  const { db, owner } = await setup();
  const cat = await createCategory(db, owner, 'Face Care');
  const id = await createProduct(db, owner, { sku: 'bc-wc-30', name: 'Whitening Cream 30g', category_id: cat, purchase_price: 210, retail_price: 350, distributor_price: 280, min_stock: 24 });
  const [p] = await listProducts(db, owner, { q: 'whitening' });
  assert.equal(p.id, id);
  assert.equal(p.sku, 'BC-WC-30');
  assert.equal(p.category, 'Face Care');
  assert.equal(p.purchase_price, 210);
  assert.ok(isValidEan13(p.barcode!));
  assert.equal((await listProducts(db, owner, { q: p.barcode! })).length, 1, 'search by barcode');
  assert.equal((await priceHistory(db, owner, id)).length, 3);
  await assert.rejects(createProduct(db, owner, { sku: 'BC-WC-30', name: 'Copy' }), /already used/);
  await assert.rejects(createProduct(db, owner, { sku: 'X1', name: 'Bad barcode', barcode: '4006381333932' }), /check digit/);
  await assert.rejects(createProduct(db, owner, { sku: 'X2', name: 'Same barcode', barcode: p.barcode }), /another product/);
});

test('storekeeper can add products but cannot set or change prices, and never sees cost', async () => {
  const { db, owner, store } = await setup();
  await assert.rejects(createProduct(db, store, { sku: 'S1', name: 'Serum', retail_price: 500 }), /selling prices/);
  await assert.rejects(createProduct(db, store, { sku: 'S1', name: 'Serum', purchase_price: 100 }), /purchase cost/);
  const id = await createProduct(db, store, { sku: 'S1', name: 'Serum' });
  await updateProduct(db, owner, id, { sku: 'S1', name: 'Serum', purchase_price: 300, retail_price: 600 });
  const [row] = await listProducts(db, store, { q: 'serum' });
  assert.equal(row.purchase_price, null, 'cost hidden from storekeeper');
  assert.equal(row.retail_price, 600);
  // Storekeeper edits the name; hidden cost must be kept, not reset to zero.
  await updateProduct(db, store, id, { sku: 'S1', name: 'Face Serum', retail_price: 600 });
  const [after] = await listProducts(db, owner, { q: 'serum' });
  assert.equal(after.name, 'Face Serum');
  assert.equal(after.purchase_price, 300);
  await assert.rejects(updateProduct(db, store, id, { sku: 'S1', name: 'Face Serum', retail_price: 650 }), /may not change prices/);
  assert.ok((await priceHistory(db, store, id)).every((h) => h.price_type !== 'purchase'), 'cost history hidden too');
});

test('price change is logged with reason; deactivated products leave the website', async () => {
  const { db, owner } = await setup();
  const id = await createProduct(db, owner, { sku: 'P1', name: 'Face Wash', retail_price: 300, distributor_price: 240, show_price_on_website: true });
  await updateProduct(db, owner, id, { sku: 'P1', name: 'Face Wash', retail_price: 320, distributor_price: 240, show_price_on_website: true }, 'Biocos rate change');
  const h = await priceHistory(db, owner, id);
  assert.equal(h[0].price_type, 'retail');
  assert.equal(Number(h[0].old_price), 300);
  assert.equal(Number(h[0].new_price), 320);
  assert.equal(h[0].reason, 'Biocos rate change');
  assert.equal((await publicProducts(db)).length, 1);
  await setProductStatus(db, owner, id, 'inactive');
  assert.equal((await publicProducts(db)).length, 0);
});

test('website view never contains cost or distributor price, and hides price unless allowed', async () => {
  const { db, owner } = await setup();
  const cat = await createCategory(db, owner, 'Hair');
  await createProduct(db, owner, { sku: 'H1', name: 'Hair Oil', category_id: cat, purchase_price: 90, retail_price: 250, distributor_price: 180, show_price_on_website: true });
  await createProduct(db, owner, { sku: 'H2', name: 'Shampoo', category_id: cat, purchase_price: 120, retail_price: 400, distributor_price: 300 });
  await createProduct(db, owner, { sku: 'H3', name: 'Hidden Item', show_on_website: false, retail_price: 100 });
  const list = await publicProducts(db);
  assert.deepEqual(list.map((p) => [p.name, p.price]), [['Hair Oil', 250], ['Shampoo', null]]);
  const text = JSON.stringify(list);
  assert.ok(!text.includes('180') && !text.includes('300') && !text.includes('"90') && !text.includes('120'), 'no cost or distributor price leaks');
  assert.deepEqual(await publicCategories(db), ['Hair']);
  assert.equal((await publicProducts(db, { slug: 'hair-oil' }))[0].name, 'Hair Oil');
  assert.equal((await publicProducts(db, { category: 'Hair', q: 'sham' })).length, 1);
});

test('pictures: type checked from bytes, size limited, hidden products not served publicly', async () => {
  const { db, owner } = await setup();
  const id = await createProduct(db, owner, { sku: 'IMG1', name: 'Lotion' });
  await assert.rejects(saveProductImage(db, owner, id, new TextEncoder().encode('<script>alert(1)</script>')), /JPG, PNG or WEBP/);
  await assert.rejects(saveProductImage(db, owner, id, new Uint8Array(2 * 1024 * 1024 + 1).fill(0xff)), /larger than 2 MB/);
  const imgId = await saveProductImage(db, owner, id, PNG);
  const pub = await readProductImage(db, imgId, false);
  assert.equal(pub!.mime, 'image/png');
  assert.equal((await publicProducts(db))[0].image, `/media/product/${imgId}`);
  await setProductStatus(db, owner, id, 'inactive');
  assert.equal(await readProductImage(db, imgId, false), null);
  assert.ok(await readProductImage(db, imgId, true), 'staff still see it');
});

test('settings: owner edits company details with validation; WhatsApp number format; inquiries', async () => {
  const { db, owner, store } = await setup();
  await updateSettings(db, owner, { company_phone: '070 123 4567', company_whatsapp: '0701234567', company_address: 'Mandawi, Kabul', password: 'x' } as any);
  const s = await getSettings(db);
  assert.equal(s.company_address, 'Mandawi, Kabul');
  assert.equal(s.password, undefined, 'unknown keys ignored');
  await assert.rejects(updateSettings(db, owner, { company_phone: 'call me' }), /phone number/);
  await assert.rejects(updateSettings(db, store, { company_phone: '070 123 4567' }), /do not have permission/);
  assert.equal(whatsappNumber('070 123 4567'), '93701234567');
  assert.equal(whatsappNumber('+93 79 987 6543'), '93799876543');
  assert.equal(whatsappNumber('0093701234567'), '93701234567');
  assert.equal(whatsappNumber('0300-1234567'), '923001234567', 'Pakistani numbers still work');
  assert.equal(whatsappNumber('12345'), null);
  await createInquiry(db, { name: 'Ahmad', phone: '0781234567', city: 'Herat', message: 'Price list please', product: 'Face Wash' });
  await assert.rejects(createInquiry(db, { name: '', phone: '0321' }), /name/);
  for (let i = 0; i < 4; i++) await createInquiry(db, { name: 'A', phone: '0781234567' });
  await assert.rejects(createInquiry(db, { name: 'A', phone: '0781234567' }), /already have your messages/);
});
