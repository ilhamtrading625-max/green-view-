'use server';
import { redirect } from 'next/navigation';
import { changePassword, createUser, requirePermission, setUserAccess, setUserStatus } from '@/lib/core/auth.ts';
import { BusinessError } from '@/lib/core/util.ts';
import { currentUser, db } from '@/lib/server/context.ts';

function fail(path: string, e: unknown): never {
  if (e instanceof BusinessError) redirect(`${path}?error=${encodeURIComponent(e.message)}`);
  throw e;
}

export async function addUser(form: FormData): Promise<void> {
  const actor = await currentUser();
  let id = 0;
  try {
    await requirePermission(db(), actor, 'users.manage');
    id = await createUser(db(), {
      name: String(form.get('name') ?? ''), email: String(form.get('email') ?? ''), phone: String(form.get('phone') ?? ''),
      password: String(form.get('password') ?? ''), user_type: 'employee',
      roles: form.getAll('roles').map(String), createdBy: actor!.id,
    });
  } catch (e) {
    fail('/users/new', e);
  }
  redirect(`/users/${id}?ok=${encodeURIComponent('User created. Adjust individual permissions below if needed.')}`);
}

export async function saveAccess(form: FormData): Promise<void> {
  const actor = await currentUser();
  const id = Number(form.get('user_id'));
  try {
    const overrides: Record<string, 'allow' | 'deny'> = {};
    for (const [k, v] of form.entries()) {
      if (k.startsWith('perm:') && (v === 'allow' || v === 'deny')) overrides[k.slice(5)] = v;
    }
    await setUserAccess(db(), actor!, id, form.getAll('roles').map(String), overrides);
  } catch (e) {
    fail(`/users/${id}`, e);
  }
  redirect(`/users/${id}?ok=${encodeURIComponent('Access saved.')}`);
}

export async function toggleStatus(form: FormData): Promise<void> {
  const actor = await currentUser();
  const id = Number(form.get('user_id'));
  try {
    await requirePermission(db(), actor, 'users.manage');
    await setUserStatus(db(), id, form.get('status') === 'active' ? 'active' : 'suspended', actor!.id);
  } catch (e) {
    fail(`/users/${id}`, e);
  }
  redirect(`/users/${id}?ok=${encodeURIComponent('Status updated.')}`);
}

export async function resetPassword(form: FormData): Promise<void> {
  const actor = await currentUser();
  const id = Number(form.get('user_id'));
  try {
    if (!actor) throw new BusinessError('unauthenticated', 'Please sign in.');
    if (actor.id !== id) await requirePermission(db(), actor, 'users.manage');
    const target = await db().one<{ user_type: string }>('SELECT user_type FROM users WHERE id = ?', [id]);
    if (target?.user_type === 'owner' && actor.user_type !== 'owner') throw new BusinessError('forbidden', 'Only the owner can change the owner password.');
    await changePassword(db(), id, String(form.get('password') ?? ''), actor.id);
  } catch (e) {
    fail(`/users/${id}`, e);
  }
  if (actor!.id === id) redirect('/login/staff');
  redirect(`/users/${id}?ok=${encodeURIComponent('Password changed. The user has been signed out everywhere.')}`);
}
