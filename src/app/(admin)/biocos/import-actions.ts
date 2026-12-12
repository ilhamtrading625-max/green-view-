'use server';
import { redirect } from 'next/navigation';
import { postStatement, stageStatement } from '@/lib/core/supplier-import.ts';
import { BusinessError } from '@/lib/core/util.ts';
import { currentUser, dbReady } from '@/lib/server/context.ts';

export async function uploadStatement(form: FormData): Promise<void> {
  const user = await currentUser();
  let batch = 0;
  try {
    if (!user) throw new BusinessError('unauthenticated', 'Please sign in.');
    const db = await dbReady();
    const s = await db.one<{ id: number }>("SELECT id FROM suppliers WHERE code = 'BIOCOS'");
    if (!s) throw new BusinessError('not_found', 'Biocos supplier not found.');
    const f = form.get('file');
    if (!f || typeof f === 'string' || f.size === 0) throw new BusinessError('required', 'Choose the statement file (.csv).');
    batch = await stageStatement(db, user, s.id, f.name, new Uint8Array(await f.arrayBuffer()));
  } catch (e) {
    if (e instanceof BusinessError) redirect(`/biocos?error=${encodeURIComponent(e.message)}`);
    throw e;
  }
  redirect(`/biocos/import/${batch}`);
}

export async function confirmStatement(form: FormData): Promise<void> {
  const user = await currentUser();
  const id = Number(form.get('batch'));
  let msg = '';
  try {
    if (!user) throw new BusinessError('unauthenticated', 'Please sign in.');
    const r = await postStatement(await dbReady(), user, id, Number(form.get('per1000') || 0));
    msg = `Imported ${r.saved} documents` + (r.skipped ? `, skipped ${r.skipped} already imported` : '') +
      (r.productsCreated ? `, created ${r.productsCreated} products` : '') +
      (r.openingPosted ? `. Opening balance PKR ${r.closing.toLocaleString('en-US', { minimumFractionDigits: 2 })} posted.` : '. Opening balance was not posted because the Biocos account already has entries.');
  } catch (e) {
    if (e instanceof BusinessError) redirect(`/biocos/import/${id}?error=${encodeURIComponent(e.message)}`);
    throw e;
  }
  redirect(`/biocos?ok=${encodeURIComponent(msg)}`);
}
