'use server';
import { redirect } from 'next/navigation';
import { createCustomer, postReceivables, stageReceivables, updateCustomer } from '@/lib/core/customers.ts';
import { BusinessError } from '@/lib/core/util.ts';
import { currentUser, dbReady } from '@/lib/server/context.ts';

const fields = (f: FormData) => ({
  name: String(f.get('name') ?? ''), phone: String(f.get('phone') ?? ''), address: String(f.get('address') ?? ''),
  notes: String(f.get('notes') ?? ''), customer_type: f.get('customer_type') === 'cash' ? 'cash' as const : 'credit' as const,
});

export async function addCustomer(form: FormData): Promise<void> {
  const user = await currentUser();
  let id = 0;
  try {
    if (!user) throw new BusinessError('unauthenticated', 'Please sign in.');
    id = await createCustomer(await dbReady(), user, fields(form));
  } catch (e) {
    if (e instanceof BusinessError) redirect(`/customers?error=${encodeURIComponent(e.message)}`);
    throw e;
  }
  redirect(`/customers/${id}?ok=${encodeURIComponent('Customer added.')}`);
}

export async function saveCustomer(form: FormData): Promise<void> {
  const user = await currentUser();
  const id = Number(form.get('id'));
  try {
    if (!user) throw new BusinessError('unauthenticated', 'Please sign in.');
    await updateCustomer(await dbReady(), user, id, fields(form));
  } catch (e) {
    if (e instanceof BusinessError) redirect(`/customers/${id}?error=${encodeURIComponent(e.message)}`);
    throw e;
  }
  redirect(`/customers/${id}?ok=${encodeURIComponent('Saved.')}`);
}

export async function uploadReceivables(form: FormData): Promise<void> {
  const user = await currentUser();
  let id = 0;
  try {
    if (!user) throw new BusinessError('unauthenticated', 'Please sign in.');
    const f = form.get('file');
    if (!f || typeof f === 'string' || f.size === 0) throw new BusinessError('required', 'Choose the file (.csv).');
    id = await stageReceivables(await dbReady(), user, f.name, new Uint8Array(await f.arrayBuffer()), String(form.get('date') ?? ''));
  } catch (e) {
    if (e instanceof BusinessError) redirect(`/customers/opening?error=${encodeURIComponent(e.message)}`);
    throw e;
  }
  redirect(`/customers/opening/${id}`);
}

export async function confirmReceivables(form: FormData): Promise<void> {
  const user = await currentUser();
  const id = Number(form.get('batch'));
  let msg = '';
  try {
    if (!user) throw new BusinessError('unauthenticated', 'Please sign in.');
    const r = await postReceivables(await dbReady(), user, id);
    msg = `Saved ${r.customers} customer balances, total AFN ${r.total.toLocaleString('en-US')}.` + (r.created ? ` ${r.created} customers created.` : '');
  } catch (e) {
    if (e instanceof BusinessError) redirect(`/customers/opening/${id}?error=${encodeURIComponent(e.message)}`);
    throw e;
  }
  redirect(`/customers?ok=${encodeURIComponent(msg)}`);
}
