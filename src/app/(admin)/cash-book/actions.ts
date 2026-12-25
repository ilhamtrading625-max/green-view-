'use server';
import { redirect } from 'next/navigation';
import { postCashBook, stageCashBook } from '@/lib/core/cash-import.ts';
import { BusinessError } from '@/lib/core/util.ts';
import { currentUser, dbReady } from '@/lib/server/context.ts';

export async function uploadCashBook(form: FormData): Promise<void> {
  const user = await currentUser();
  let id = 0;
  try {
    if (!user) throw new BusinessError('unauthenticated', 'Please sign in.');
    const f = form.get('file');
    if (!f || typeof f === 'string' || f.size === 0) throw new BusinessError('required', 'Choose the file (.csv).');
    id = await stageCashBook(await dbReady(), user, f.name, new Uint8Array(await f.arrayBuffer()));
  } catch (e) {
    if (e instanceof BusinessError) redirect(`/cash-book?error=${encodeURIComponent(e.message)}`);
    throw e;
  }
  redirect(`/cash-book/${id}`);
}

export async function confirmCashBook(form: FormData): Promise<void> {
  const user = await currentUser();
  const id = Number(form.get('batch'));
  let msg = '';
  try {
    if (!user) throw new BusinessError('unauthenticated', 'Please sign in.');
    const r = await postCashBook(await dbReady(), user, id);
    msg = `Saved ${r.entries} cash entries. Cash in hand: AFN ${Math.round(r.closing).toLocaleString('en-US')}.` + (r.created ? ` ${r.created} customers created.` : '');
  } catch (e) {
    if (e instanceof BusinessError) redirect(`/cash-book/${id}?error=${encodeURIComponent(e.message)}`);
    throw e;
  }
  redirect(`/dashboard/cash?ok=${encodeURIComponent(msg)}`);
}
