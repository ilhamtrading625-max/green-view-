// Products: catalogue data, prices (with history), barcodes, pictures, and the safe public view for the website.
import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import type { Db } from '../db/types.ts';
import { insert, update } from '../db/types.ts';
import { audit } from './audit.ts';
import { can, requirePermission, type User } from './auth.ts';
import { BusinessError, nowLocal, r2, r3, r4, todayLocal } from './util.ts';
import { PRODUCT_CATEGORIES } from './catalog.ts';

// ───────── Barcodes ─────────

/** EAN-13 check digit for a 12-digit string. */
export function ean13CheckDigit(d12: string): number {
  if (!/^\d{12}$/.test(d12)) throw new BusinessError('invalid_barcode', 'EAN-13 base must be 12 digits.');
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(d12[i]) * (i % 2 === 0 ? 1 : 3);
  return (10 - (sum % 10)) % 10;
}

export function isValidEan13(code: string): boolean {
  return /^\d{13}$/.test(code) && ean13CheckDigit(code.slice(0, 12)) === Number(code[12]);
}

/** Internal store barcode: prefix 200 (reserved for in-store use) + product id, EAN-13. */
export function internalBarcode(productId: number): string {
  const base = '200' + String(productId).padStart(9, '0');
  return base + ean13CheckDigit(base);
}

const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
const G = ['0100111', '0110011', '0011011', '0100001', '0011101', '0111001', '0000101', '0010001', '0001001', '0010111'];
const R = ['1110010', '1100110', '1101100', '1000010', '1011100', '1001110', '1010000', '1000100', '1001000', '1110100'];
const PARITY = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];

/** EAN-13 as a bar pattern of 0/1 modules (95 modules). */
export function ean13Modules(code: string): string {
  if (!isValidEan13(code)) throw new BusinessError('invalid_barcode', `Not a valid EAN-13: ${code}`);
  const first = Number(code[0]);
  let bits = '101';
  for (let i = 1; i <= 6; i++) bits += (PARITY[first][i - 1] === 'L' ? L : G)[Number(code[i])];
  bits += '01010';
  for (let i = 7; i <= 12; i++) bits += R[Number(code[i])];
  return bits + '101';
}

/** Printable SVG barcode label (no external library needed). */
export function barcodeSvg(code: string, label = ''): string {
  const bits = ean13Modules(code);
  const m = 2;
  const quiet = 11 * m;
  const w = quiet * 2 + bits.length * m;
  const guard = new Set([0, 1, 2, 45, 46, 47, 48, 49, 92, 93, 94]);
  let rects = '';
  for (let i = 0; i < bits.length; i++) {
    if (bits[i] === '1') rects += `<rect x="${quiet + i * m}" y="${label ? 22 : 6}" width="${m}" height="${guard.has(i) ? 70 : 62}"/>`;
  }
  const top = label ? `<text x="${w / 2}" y="15" font-size="12" text-anchor="middle" font-family="sans-serif">${escapeXml(label.slice(0, 40))}</text>` : '';
  const y = label ? 100 : 84;
  const digits = `<text x="${quiet - 4}" y="${y}" font-size="14" text-anchor="end" font-family="monospace">${code[0]}</text>`
    + `<text x="${quiet + 24 * m}" y="${y}" font-size="14" text-anchor="middle" font-family="monospace" letter-spacing="2">${code.slice(1, 7)}</text>`
    + `<text x="${quiet + 70 * m}" y="${y}" font-size="14" text-anchor="middle" font-family="monospace" letter-spacing="2">${code.slice(7)}</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${y + 6}" width="${w}" height="${y + 6}" role="img" aria-label="Barcode ${code}"><rect width="100%" height="100%" fill="#fff"/>${top}<g fill="#000">${rects}</g>${digits}</svg>`;
}

function escapeXml(s: string): string {
  return s.replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;' })[c]!);
}

// ───────── Helpers ─────────

export function slugify(text: string): string {
  const s = text.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
  return s || 'product';
}

async function uniqueSlug(db: Db, base: string, exceptId?: number): Promise<string> {
  let slug = base;
  for (let n = 2; ; n++) {
    const row = await db.one<{ id: number }>('SELECT id FROM products WHERE slug = ?', [slug]);
    if (!row || row.id === exceptId) return slug;
    slug = `${base}-${n}`;
  }
}

function money(v: unknown, field: string): number {
  const n = Number(v ?? 0);
  if (!Number.isFinite(n) || n < 0) throw new BusinessError('invalid_amount', `${field} must be zero or more.`);
  return n;
}

// ───────── Categories ─────────

export async function createCategory(db: Db, actor: User, name: string): Promise<number> {
  await requirePermission(db, actor, 'products.create');
  const clean = name.trim().slice(0, 100);
  if (!clean) throw new BusinessError('required', 'Category name is required.');
  if (await db.one('SELECT id FROM product_categories WHERE name = ?', [clean])) throw new BusinessError('duplicate', 'This category already exists.');
  const now = nowLocal();
  const id = await insert(db, 'product_categories', { name: clean, is_active: 1, created_at: now, updated_at: now });
  await audit(db, actor.id, 'category.created', 'product_categories', id, null, { name: clean });
  return id;
}

export async function listCategories(db: Db): Promise<Array<{ id: number; name: string; products: number }>> {
  return db.all(`SELECT c.id, c.name, (SELECT COUNT(*) FROM products p WHERE p.category_id = c.id) AS products
                   FROM product_categories c WHERE c.is_active = 1 ORDER BY c.name`);
}

// ───────── Products ─────────

export interface ProductInput {
  sku: string;
  name: string;
  name_ur?: string | null;
  category_id?: number | null;
  description?: string | null;
  unit?: string;
  purchase_price?: number;
  retail_price?: number;
  distributor_price?: number;
  min_stock?: number;
  track_expiry?: boolean;
  show_on_website?: boolean;
  show_price_on_website?: boolean;
  barcode?: string | null; // a manufacturer barcode; leave empty to generate one
}

function cleanInput(i: ProductInput) {
  const sku = i.sku.trim().toUpperCase().slice(0, 50);
  const name = i.name.trim().slice(0, 200);
  if (!sku) throw new BusinessError('required', 'Product code (SKU) is required.');
  if (!/^[A-Z0-9][A-Z0-9._/-]*$/.test(sku)) throw new BusinessError('invalid_sku', 'Product code may use letters, numbers and - _ . / only.');
  if (!name) throw new BusinessError('required', 'Product name is required.');
  const unit = (i.unit ?? 'pcs').trim().slice(0, 20) || 'pcs';
  return {
    sku, name, unit,
    name_ur: i.name_ur?.trim().slice(0, 200) || null,
    category_id: i.category_id || null,
    description: i.description?.trim().slice(0, 5000) || null,
    purchase_price: r4(money(i.purchase_price, 'Purchase price')),
    retail_price: r2(money(i.retail_price, 'Retail price')),
    distributor_price: r2(money(i.distributor_price, 'Distributor price')),
    min_stock: r3(money(i.min_stock, 'Minimum stock')),
    track_expiry: i.track_expiry === false ? 0 : 1,
    show_on_website: i.show_on_website === false ? 0 : 1,
    show_price_on_website: i.show_price_on_website ? 1 : 0,
  };
}

async function checkBarcode(db: Db, code: string, exceptProductId?: number): Promise<string> {
  const c = code.trim();
  if (!/^[0-9A-Za-z-]{4,64}$/.test(c)) throw new BusinessError('invalid_barcode', 'Barcode may use letters, numbers and dashes (4–64 characters).');
  if (/^\d{13}$/.test(c) && !isValidEan13(c)) throw new BusinessError('invalid_barcode', 'This 13-digit barcode has a wrong check digit. Please re-type it.');
  const other = await db.one<{ product_id: number }>('SELECT product_id FROM product_barcodes WHERE barcode = ?', [c]);
  if (other && other.product_id !== exceptProductId) throw new BusinessError('duplicate', 'This barcode already belongs to another product.');
  return c;
}

export async function createProduct(db: Db, actor: User, input: ProductInput): Promise<number> {
  await requirePermission(db, actor, 'products.create');
  const v = cleanInput(input);
  // Prices on a new product: cost needs cost access; selling prices need price-change rights.
  if (v.purchase_price > 0 && !(await can(db, actor, 'products.view_cost'))) throw new BusinessError('forbidden', 'You may not set purchase cost.');
  if ((v.retail_price > 0 || v.distributor_price > 0) && !(await can(db, actor, 'products.change_price'))) {
    throw new BusinessError('forbidden', 'You may not set selling prices. Ask the owner.');
  }
  return db.tx(async (tx) => {
    if (await tx.one('SELECT id FROM products WHERE sku = ?', [v.sku])) throw new BusinessError('duplicate', `Product code ${v.sku} is already used.`);
    if (v.category_id && !(await tx.one('SELECT id FROM product_categories WHERE id = ?', [v.category_id]))) throw new BusinessError('not_found', 'Category not found.');
    const manual = input.barcode?.trim() ? await checkBarcode(tx, input.barcode) : null;
    const now = nowLocal();
    const id = await insert(tx, 'products', {
      ...v, slug: await uniqueSlug(tx, slugify(v.name)), status: 'active', created_by: actor.id, created_at: now, updated_at: now,
    });
    const code = manual ?? internalBarcode(id);
    await insert(tx, 'product_barcodes', { product_id: id, barcode: code, format: /^\d{13}$/.test(code) ? 'EAN13' : 'CODE128', is_primary: 1, created_at: now, updated_at: now });
    for (const [type, price] of [['purchase', v.purchase_price], ['retail', v.retail_price], ['distributor', v.distributor_price]] as const) {
      if (price > 0) await insert(tx, 'product_price_history', { product_id: id, price_type: type, old_price: 0, new_price: price, effective_from: todayLocal(), reason: 'New product', created_by: actor.id, created_at: now, updated_at: now });
    }
    await audit(tx, actor.id, 'product.created', 'products', id, null, { ...v, barcode: code });
    return id;
  });
}

export async function updateProduct(db: Db, actor: User, id: number, input: ProductInput, reason = ''): Promise<void> {
  await requirePermission(db, actor, 'products.edit');
  const v = cleanInput(input);
  await db.tx(async (tx) => {
    const old = await tx.one<Record<string, any>>(`SELECT * FROM products WHERE id = ?${tx.lock}`, [id]);
    if (!old) throw new BusinessError('not_found', 'Product not found.');
    const clash = await tx.one<{ id: number }>('SELECT id FROM products WHERE sku = ? AND id <> ?', [v.sku, id]);
    if (clash) throw new BusinessError('duplicate', `Product code ${v.sku} is already used.`);
    const seeCost = await can(tx, actor, 'products.view_cost');
    if (!seeCost) v.purchase_price = Number(old.purchase_price); // cannot see it, so cannot change it
    const changes: Array<['purchase' | 'retail' | 'distributor', number, number]> = [];
    if (r4(old.purchase_price) !== v.purchase_price) changes.push(['purchase', Number(old.purchase_price), v.purchase_price]);
    if (r2(old.retail_price) !== v.retail_price) changes.push(['retail', Number(old.retail_price), v.retail_price]);
    if (r2(old.distributor_price) !== v.distributor_price) changes.push(['distributor', Number(old.distributor_price), v.distributor_price]);
    if (changes.length && !(await can(tx, actor, 'products.change_price'))) throw new BusinessError('forbidden', 'You may not change prices. Ask the owner.');
    const now = nowLocal();
    const slug = v.name !== old.name ? await uniqueSlug(tx, slugify(v.name), id) : old.slug;
    await update(tx, 'products', { ...v, slug, updated_at: now }, 'id = ?', [id]);
    for (const [type, from, to] of changes) {
      await insert(tx, 'product_price_history', { product_id: id, price_type: type, old_price: from, new_price: to, effective_from: todayLocal(), reason: reason.slice(0, 500) || null, created_by: actor.id, created_at: now, updated_at: now });
    }
    if (input.barcode?.trim()) {
      const code = await checkBarcode(tx, input.barcode, id);
      const primary = await tx.one<{ id: number; barcode: string }>('SELECT id, barcode FROM product_barcodes WHERE product_id = ? AND is_primary = 1', [id]);
      if (!primary) await insert(tx, 'product_barcodes', { product_id: id, barcode: code, format: /^\d{13}$/.test(code) ? 'EAN13' : 'CODE128', is_primary: 1, created_at: now, updated_at: now });
      else if (primary.barcode !== code) await update(tx, 'product_barcodes', { barcode: code, format: /^\d{13}$/.test(code) ? 'EAN13' : 'CODE128', updated_at: now }, 'id = ?', [primary.id]);
    }
    const { purchase_price: _a, ...oldSafe } = old;
    await audit(tx, actor.id, 'product.updated', 'products', id, seeCost ? old : oldSafe, { ...v, price_changes: changes });
  });
}

export async function setProductStatus(db: Db, actor: User, id: number, status: 'active' | 'inactive'): Promise<void> {
  await requirePermission(db, actor, 'products.edit');
  const old = await db.one<{ status: string }>('SELECT status FROM products WHERE id = ?', [id]);
  if (!old) throw new BusinessError('not_found', 'Product not found.');
  await update(db, 'products', { status, updated_at: nowLocal() }, 'id = ?', [id]);
  await audit(db, actor.id, `product.${status === 'active' ? 'activated' : 'deactivated'}`, 'products', id, { status: old.status }, { status });
}

export interface ProductRow {
  id: number; sku: string; name: string; name_ur: string | null; category: string | null; category_id: number | null;
  unit: string; retail_price: number; distributor_price: number; purchase_price: number | null; min_stock: number;
  status: string; show_on_website: number; show_price_on_website: number; slug: string; image_id: number | null; has_text: boolean;
  barcode: string | null; stock: number;
}

/** Admin list. Purchase cost is blanked unless the user may see costs. */
export async function listProducts(db: Db, actor: User, f: { q?: string; categoryId?: number; status?: string } = {}): Promise<ProductRow[]> {
  await requirePermission(db, actor, 'products.view');
  const where: string[] = ['1 = 1'];
  const params: Array<string | number> = [];
  if (f.q?.trim()) {
    const like = `%${f.q.trim().toLowerCase()}%`;
    where.push('(LOWER(p.name) LIKE ? OR LOWER(p.sku) LIKE ? OR p.name_ur LIKE ? OR EXISTS (SELECT 1 FROM product_barcodes pb WHERE pb.product_id = p.id AND pb.barcode = ?))');
    params.push(like, like, `%${f.q.trim()}%`, f.q.trim());
  }
  if (f.categoryId) { where.push('p.category_id = ?'); params.push(f.categoryId); }
  if (f.status === 'active' || f.status === 'inactive') { where.push('p.status = ?'); params.push(f.status); }
  const rows = await db.all<any>(
    `SELECT p.id, p.sku, p.name, p.name_ur, c.name AS category, p.category_id, p.unit, p.retail_price, p.distributor_price, p.purchase_price,
            p.min_stock, p.status, p.show_on_website, p.show_price_on_website, p.slug,
            CASE WHEN p.description IS NULL OR p.description = '' THEN 0 ELSE 1 END AS has_text,
            (SELECT MAX(i.id) FROM product_images i WHERE i.product_id = p.id AND i.is_primary = 1) AS image_id,
            (SELECT b.barcode FROM product_barcodes b WHERE b.product_id = p.id AND b.is_primary = 1 LIMIT 1) AS barcode,
            (SELECT COALESCE(SUM(sb.quantity), 0) FROM stock_balances sb JOIN warehouses w ON w.id = sb.warehouse_id
              WHERE sb.product_id = p.id AND w.kind IN ('main','branch')) AS stock
       FROM products p LEFT JOIN product_categories c ON c.id = p.category_id
      WHERE ${where.join(' AND ')} ORDER BY p.status = 'active' DESC, p.name LIMIT 500`, params);
  const seeCost = await can(db, actor, 'products.view_cost');
  return rows.map((r) => ({
    ...r, retail_price: Number(r.retail_price), distributor_price: Number(r.distributor_price),
    purchase_price: seeCost ? Number(r.purchase_price) : null, min_stock: Number(r.min_stock), stock: Number(r.stock),
    image_id: r.image_id ? Number(r.image_id) : null, has_text: Number(r.has_text) === 1,
  }));
}

export async function getProduct(db: Db, actor: User, id: number): Promise<ProductRow | null> {
  await requirePermission(db, actor, 'products.view');
  const all = await db.all<{ id: number }>('SELECT id FROM products WHERE id = ?', [id]);
  if (!all.length) return null;
  const rows = await listProducts(db, actor, {});
  return rows.find((r) => r.id === id) ?? null;
}

export async function priceHistory(db: Db, actor: User, productId: number) {
  await requirePermission(db, actor, 'products.view');
  const seeCost = await can(db, actor, 'products.view_cost');
  const rows = await db.all<{ price_type: string; old_price: string; new_price: string; effective_from: string; reason: string | null; name: string | null; created_at: string }>(
    `SELECT h.price_type, h.old_price, h.new_price, h.effective_from, h.reason, u.name, h.created_at
       FROM product_price_history h LEFT JOIN users u ON u.id = h.created_by WHERE h.product_id = ? ORDER BY h.id DESC LIMIT 50`, [productId]);
  return rows.filter((r) => seeCost || r.price_type !== 'purchase');
}

// ───────── Pictures ─────────

const IMAGE_TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;

function sniffImage(buf: Uint8Array): string | null {
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png';
  if (buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46 && buf[8] === 0x57 && buf[9] === 0x45 && buf[10] === 0x42 && buf[11] === 0x50) return 'image/webp';
  return null;
}

/** Saves a product picture in the database (survives redeploys). The file's real type is checked from its bytes. */
export async function saveProductImage(db: Db, actor: User, productId: number, bytes: Uint8Array): Promise<number> {
  await requirePermission(db, actor, 'products.edit');
  if (!bytes.length) throw new BusinessError('required', 'Choose a picture.');
  if (bytes.length > MAX_IMAGE_BYTES) throw new BusinessError('too_large', 'Picture is larger than 2 MB. Please use a smaller one.');
  const mime = sniffImage(bytes);
  if (!mime || !IMAGE_TYPES[mime]) throw new BusinessError('bad_type', 'Only JPG, PNG or WEBP pictures are allowed.');
  return db.tx(async (tx) => {
    if (!(await tx.one('SELECT id FROM products WHERE id = ?', [productId]))) throw new BusinessError('not_found', 'Product not found.');
    await tx.run('UPDATE product_images SET is_primary = 0 WHERE product_id = ?', [productId]);
    const now = nowLocal();
    const sha = createHash('sha256').update(bytes).digest('hex');
    const id = await insertBlob(tx, { product_id: productId, mime, data: bytes, size_bytes: bytes.length, sha256: sha, is_primary: 1, created_by: actor.id, created_at: now, updated_at: now });
    await update(tx, 'products', { image_path: `/media/product/${id}`, updated_at: now }, 'id = ?', [productId]);
    await audit(tx, actor.id, 'product.image_changed', 'products', productId, null, { image_id: id, bytes: bytes.length });
    return id;
  });
}

async function insertBlob(db: Db, row: Record<string, any>): Promise<number> {
  const cols = Object.keys(row);
  const r = await db.run(`INSERT INTO product_images (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`, cols.map((c) => (c === 'data' ? Buffer.from(row[c]) : row[c])) as any);
  return r.insertId;
}

/** Public picture read: only pictures of active products shown on the website, or any picture for signed-in staff. */
export async function readProductImage(db: Db, imageId: number, staff: boolean): Promise<{ mime: string; data: Uint8Array; sha256: string } | null> {
  const row = await db.one<{ mime: string; data: Uint8Array; sha256: string; status: string; show_on_website: number }>(
    `SELECT i.mime, i.data, i.sha256, p.status, p.show_on_website FROM product_images i JOIN products p ON p.id = i.product_id WHERE i.id = ?`, [imageId]);
  if (!row) return null;
  if (!staff && (row.status !== 'active' || Number(row.show_on_website) !== 1)) return null;
  return { mime: row.mime, data: row.data, sha256: row.sha256 };
}

// ───────── Public website view (no costs, no distributor prices) ─────────

export interface PublicProduct { slug: string; name: string; name_ur: string | null; category: string | null; description: string | null; unit: string; price: number | null; image: string | null }

export async function publicProducts(db: Db, f: { q?: string; category?: string; slug?: string; limit?: number } = {}): Promise<PublicProduct[]> {
  const where = ["p.status = 'active'", 'p.show_on_website = 1'];
  const params: Array<string | number> = [];
  if (f.slug) { where.push('p.slug = ?'); params.push(f.slug); }
  if (f.q?.trim()) { where.push('(LOWER(p.name) LIKE ? OR p.name_ur LIKE ?)'); params.push(`%${f.q.trim().toLowerCase()}%`, `%${f.q.trim()}%`); }
  if (f.category) { where.push('c.name = ?'); params.push(f.category); }
  const limit = Math.max(1, Math.min(200, Math.floor(f.limit ?? 200)));
  const rows = await db.all<any>(
    `SELECT p.slug, p.name, p.name_ur, c.name AS category, p.description, p.unit, p.show_price_on_website, p.retail_price,
            (SELECT MAX(i.id) FROM product_images i WHERE i.product_id = p.id AND i.is_primary = 1) AS image_id
       FROM products p LEFT JOIN product_categories c ON c.id = p.category_id
      WHERE ${where.join(' AND ')} ORDER BY p.name LIMIT ${limit}`, params);
  return rows.map((r) => ({
    slug: r.slug, name: r.name, name_ur: r.name_ur, category: r.category, description: r.description, unit: r.unit,
    price: Number(r.show_price_on_website) === 1 && Number(r.retail_price) > 0 ? Number(r.retail_price) : null,
    image: r.image_id ? `/media/product/${r.image_id}` : null,
  }));
}

export async function publicCategories(db: Db): Promise<string[]> {
  const rows = await db.all<{ name: string }>(
    `SELECT DISTINCT c.name FROM product_categories c JOIN products p ON p.category_id = c.id
      WHERE c.is_active = 1 AND p.status = 'active' AND p.show_on_website = 1 ORDER BY c.name`);
  const rank = (n: string) => { const i = PRODUCT_CATEGORIES.indexOf(n); return i < 0 ? 99 : i; };
  return rows.map((r) => r.name).sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
}
