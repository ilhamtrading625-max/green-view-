'use server';
import { redirect } from 'next/navigation';
import { createReturn, createSale } from '@/lib/core/sales.ts';
import { saveSalesHistory } from '@/lib/core/sales-history.ts';
import { BusinessError, todayLocal } from '@/lib/core/util.ts';
import { currentUser, dbReady } from '@/lib/server/context.ts';

export async function saveSale(form: FormData): Promise<void> {
  const user = await currentUser();
  let id = 0;
  try {
    if (!user) throw new BusinessError('unauthenticated', 'Please sign in.');
    const p = JSON.parse(String(form.get('payload') ?? '{}'));
    id = await createSale(await dbReady(), user, {
      date: String(form.get('date') || todayLocal()), customerId: p.customerId ?? null, customerName: String(form.get('customerName') ?? ''),
      items: Array.isArray(p.items) ? p.items : [], discount: Number(p.discount) || 0, paid: Number(p.paid) || 0,
    });
  } catch (e) {
    if (e instanceof BusinessError) redirect(`/sales/new?error=${encodeURIComponent(e.message)}`);
    throw e;
  }
  redirect(`/sales/${id}?ok=1`);
}

export async function saveReturn(form: FormData): Promise<void> {
  const user = await currentUser();
  const saleId = Number(form.get('sale'));
  try {
    if (!user) throw new BusinessError('unauthenticated', 'Please sign in.');
    const items: Array<{ itemId: number; qty: number }> = [];
    for (const [k, v] of form.entries()) if (k.startsWith('q_') && Number(v) > 0) items.push({ itemId: Number(k.slice(2)), qty: Number(v) });
    await createReturn(await dbReady(), user, saleId, { date: todayLocal(), items, refund: Number(form.get('refund') || 0), reason: String(form.get('reason') ?? '') });
  } catch (e) {
    if (e instanceof BusinessError) redirect(`/sales/${saleId}/return?error=${encodeURIComponent(e.message)}`);
    throw e;
  }
  redirect(`/sales/${saleId}?returned=1`);
}

export async function uploadSalesHistory(form: FormData): Promise<void> {
  const user = await currentUser();
  try {
    if (!user) throw new BusinessError('unauthenticated', 'Please sign in.');
    const f = form.get('file');
    if (!f || typeof f === 'string' || f.size === 0) throw new BusinessError('required', 'Choose the file (.csv).');
    await saveSalesHistory(await dbReady(), user, f.name, new Uint8Array(await f.arrayBuffer()));
  } catch (e) {
    if (e instanceof BusinessError) redirect(`/sales/history?error=${encodeURIComponent(e.message)}`);
    throw e;
  }
  redirect('/sales/history?ok=1');
}
