'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { createCategory, createProduct, saveProductImage, setProductStatus, updateProduct, type ProductInput } from '@/lib/core/products.ts';
import { BusinessError } from '@/lib/core/util.ts';
import { fetchBiocosPictures } from '@/lib/core/biocos-pictures.ts';
import { currentUser, dbReady } from '@/lib/server/context.ts';

function fail(path: string, e: unknown): never {
  if (e instanceof BusinessError) redirect(`${path}${path.includes('?') ? '&' : '?'}error=${encodeURIComponent(e.message)}`);
  throw e;
}

function readInput(form: FormData): ProductInput {
  const num = (k: string) => (form.get(k) === null || form.get(k) === '' ? 0 : Number(form.get(k)));
  return {
    sku: String(form.get('sku') ?? ''),
    name: String(form.get('name') ?? ''),
    name_ur: String(form.get('name_ur') ?? ''),
    category_id: Number(form.get('category_id') || 0) || null,
    description: String(form.get('description') ?? ''),
    unit: String(form.get('unit') ?? 'pcs'),
    purchase_price: num('purchase_price'),
    retail_price: num('retail_price'),
    distributor_price: num('distributor_price'),
    min_stock: num('min_stock'),
    track_expiry: form.get('track_expiry') === 'on',
    show_on_website: form.get('show_on_website') === 'on',
    show_price_on_website: form.get('show_price_on_website') === 'on',
    barcode: String(form.get('barcode') ?? ''),
  };
}

async function picture(form: FormData): Promise<Uint8Array | null> {
  const f = form.get('image');
  if (!f || typeof f === 'string' || f.size === 0) return null;
  return new Uint8Array(await f.arrayBuffer());
}

export async function addProduct(form: FormData): Promise<void> {
  const user = await currentUser();
  const db = await dbReady();
  let id = 0;
  try {
    if (!user) throw new BusinessError('unauthenticated', 'Please sign in.');
    id = await createProduct(db, user, readInput(form));
    const img = await picture(form);
    if (img) await saveProductImage(db, user, id, img);
  } catch (e) {
    if (id) fail(`/products/${id}`, e); // product saved, only the picture failed
    fail('/products/new', e);
  }
  revalidatePath('/products');
  redirect(`/products/${id}?ok=${encodeURIComponent('Product saved.')}`);
}

export async function editProduct(form: FormData): Promise<void> {
  const user = await currentUser();
  const db = await dbReady();
  const id = Number(form.get('id'));
  try {
    if (!user) throw new BusinessError('unauthenticated', 'Please sign in.');
    await updateProduct(db, user, id, readInput(form), String(form.get('reason') ?? ''));
    const img = await picture(form);
    if (img) await saveProductImage(db, user, id, img);
  } catch (e) {
    fail(`/products/${id}`, e);
  }
  revalidatePath('/products');
  redirect(`/products/${id}?ok=${encodeURIComponent('Changes saved.')}`);
}

export async function toggleProduct(form: FormData): Promise<void> {
  const user = await currentUser();
  const id = Number(form.get('id'));
  try {
    if (!user) throw new BusinessError('unauthenticated', 'Please sign in.');
    await setProductStatus(await dbReady(), user, id, form.get('status') === 'active' ? 'active' : 'inactive');
  } catch (e) {
    fail(`/products/${id}`, e);
  }
  redirect(`/products/${id}?ok=${encodeURIComponent('Status updated.')}`);
}

export async function addCategory(form: FormData): Promise<void> {
  const user = await currentUser();
  try {
    if (!user) throw new BusinessError('unauthenticated', 'Please sign in.');
    await createCategory(await dbReady(), user, String(form.get('name') ?? ''));
  } catch (e) {
    fail('/products', e);
  }
  redirect(`/products?ok=${encodeURIComponent('Category added.')}`);
}

/** Picture only, from the button on the product page (the browser shrinks it first). */
export async function uploadPicture(form: FormData): Promise<{ ok: boolean; error?: string }> {
  const user = await currentUser();
  try {
    if (!user) throw new BusinessError('unauthenticated', 'Please sign in.');
    const id = Number(form.get('id'));
    const img = await picture(form);
    if (!img) throw new BusinessError('required', 'Choose a picture.');
    await saveProductImage(await dbReady(), user, id, img);
    revalidatePath(`/products/${id}`);
    revalidatePath('/products');
    revalidatePath('/');
    return { ok: true };
  } catch (e) {
    if (e instanceof BusinessError) return { ok: false, error: e.message };
    throw e;
  }
}

/** One tap: bring product pictures from the official Biocos website (only products without a picture). */
export async function fetchPicturesFromBiocos(): Promise<void> {
  const user = await currentUser();
  let msg = '';
  try {
    if (!user) throw new BusinessError('unauthenticated', 'Please sign in.');
    const r = await fetchBiocosPictures(await dbReady(), user);
    msg = `Pictures added: ${r.done.length}. Descriptions added: ${r.descriptions}.`
      + (r.skipped.length ? ` Already had a picture: ${r.skipped.length}.` : '')
      + (r.noMatch.length ? ` Not on the Biocos website (add from your phone): ${r.noMatch.join(', ')}.` : '')
      + (r.failed.length ? ` Could not fetch: ${r.failed.map((f) => `${f.name} (${f.reason})`).join(', ')}.` : '');
  } catch (e) {
    if (e instanceof BusinessError) redirect(`/products?error=${encodeURIComponent(e.message)}`);
    throw e;
  }
  revalidatePath('/products');
  revalidatePath('/');
  redirect(`/products?ok=${encodeURIComponent(msg)}`);
}
