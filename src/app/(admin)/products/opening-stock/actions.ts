'use server';
import { redirect } from 'next/navigation';
import { postOpeningStock, stageOpeningStock } from '@/lib/core/opening-stock.ts';
import { BusinessError } from '@/lib/core/util.ts';
import { currentUser, dbReady } from '@/lib/server/context.ts';

export async function uploadOpeningStock(form: FormData): Promise<void> {
  const user = await currentUser();
  let id = 0;
  try {
    if (!user) throw new BusinessError('unauthenticated', 'Please sign in.');
    const f = form.get('file');
    if (!f || typeof f === 'string' || f.size === 0) throw new BusinessError('required', 'Choose the stock file (.csv).');
    id = await stageOpeningStock(await dbReady(), user, f.name, new Uint8Array(await f.arrayBuffer()), String(form.get('date') ?? ''));
  } catch (e) {
    if (e instanceof BusinessError) redirect(`/products/opening-stock?error=${encodeURIComponent(e.message)}`);
    throw e;
  }
  redirect(`/products/opening-stock/${id}`);
}

export async function confirmOpeningStock(form: FormData): Promise<void> {
  const user = await currentUser();
  const id = Number(form.get('batch'));
  let msg = '';
  try {
    if (!user) throw new BusinessError('unauthenticated', 'Please sign in.');
    const r = await postOpeningStock(await dbReady(), user, id, Number(form.get('per1000') || 0));
    msg = `Opening stock saved: ${r.qty.toLocaleString('en-US')} pcs of ${r.products} products, value AFN ${r.value.toLocaleString('en-US', { minimumFractionDigits: 2 })}.` + (r.created ? ` ${r.created} new products created.` : '');
  } catch (e) {
    if (e instanceof BusinessError) redirect(`/products/opening-stock/${id}?error=${encodeURIComponent(e.message)}`);
    throw e;
  }
  redirect(`/products?ok=${encodeURIComponent(msg)}`);
}
