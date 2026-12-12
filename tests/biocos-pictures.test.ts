import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sqliteWithSchema } from '../src/lib/db/sqlite.ts';
import { seed } from '../src/lib/core/seed.ts';
import { createUser, type User } from '../src/lib/core/auth.ts';
import { createProduct, saveProductImage } from '../src/lib/core/products.ts';
import { fetchBiocosPictures } from '../src/lib/core/biocos-pictures.ts';

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

test('fills missing pictures from the Biocos site, skips ones that have a picture, reports misses', async () => {
  const db = sqliteWithSchema();
  await seed(db);
  const uid = await createUser(db, { name: 'O', email: 'o@gv.af', password: 'Owner#2026pass', user_type: 'owner' });
  const owner = (await db.one<User>('SELECT * FROM users WHERE id = ?', [uid]))!;
  await createProduct(db, owner, { sku: 'BC-001', name: 'NEEM SOAP' });
  await createProduct(db, owner, { sku: 'BC-002', name: 'HAIR COLOUR TUBE NO 1' });
  await createProduct(db, owner, { sku: 'BC-003', name: 'HAIR COLOUR TUBE NO 2' });
  await createProduct(db, owner, { sku: 'BC-004', name: 'ROSE WATER' });
  const has = await createProduct(db, owner, { sku: 'BC-005', name: 'UBTAN CREAM' });
  await saveProductImage(db, owner, has, PNG);
  await createProduct(db, owner, { sku: 'BC-006', name: 'SOMETHING ELSE' });
  const calls: string[] = [];
  const fetcher = async (url: string) => {
    calls.push(url);
    if (url.includes('/products.json')) return { ok: true, status: 200, json: async () => ({ products: [{ handle: 'organic-rose-water', body_html: 'Rose', images: [{ src: 'https://cdn.shopify.com/rose.png' }] }] }), arrayBuffer: async () => new ArrayBuffer(0) };
    if (url.includes('organic-rose-water.json')) return { ok: false, status: 404, json: async () => ({}), arrayBuffer: async () => new ArrayBuffer(0) };
    if (url.includes('neem-soap.json')) return { ok: true, status: 200, json: async () => ({ product: { images: [{ src: 'https://cdn.shopify.com/bad.png' }, { src: 'https://cdn.shopify.com/good.png' }] } }), arrayBuffer: async () => new ArrayBuffer(0) };
    if (url.includes('/bad.png')) return { ok: true, status: 200, json: async () => ({}), arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer };
    if (url.endsWith('.json')) return { ok: true, status: 200, json: async () => ({ product: { body_html: '<p>Soft &amp; <b>gentle</b></p><ul><li>One</li><li>Two</li></ul><script>x()</script>', image: { src: `//cdn.shopify.com/x/${url.split('/').pop()}.png?v=1` } } }), arrayBuffer: async () => new ArrayBuffer(0) };
    return { ok: true, status: 200, json: async () => ({}), arrayBuffer: async () => PNG.slice().buffer };
  };
  const r = await fetchBiocosPictures(db, owner, { fetcher });
  assert.deepEqual(r.done.sort(), ['HAIR COLOUR TUBE NO 1', 'HAIR COLOUR TUBE NO 2', 'NEEM SOAP', 'ROSE WATER']);
  assert.deepEqual(r.skipped, ['UBTAN CREAM']);
  assert.deepEqual(r.noMatch, ['SOMETHING ELSE']);
  assert.equal(r.failed.length, 0); // rose water has no own page but is found in the shop's product list
  // hair colour shared one page and one picture download
  assert.equal(calls.filter((u) => u.includes('hair-color')).length, 2);
  assert.ok(calls.some((u) => u.startsWith('https://cdn.shopify.com/') && u.includes('width=900') && u.includes('format=jpg')));
  assert.equal(r.descriptions, 4); // both hair colours, rose water, and UBTAN (has a picture, but its text is still filled)
  const d = await db.one<{ description: string }>("SELECT description FROM products WHERE name = 'HAIR COLOUR TUBE NO 1'");
  assert.equal(d!.description, 'Soft & gentle\n\n• One\n• Two');
  const n = await db.one<{ n: number }>('SELECT COUNT(*) AS n FROM product_images WHERE is_primary = 1');
  assert.equal(Number(n!.n), 5);
});
