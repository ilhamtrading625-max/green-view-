'use server';
import { asLocale } from '@/lib/i18n.ts';
// Sign-in, sign-out, first-time setup, language switch.
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { createUser, login, logout } from '@/lib/core/auth.ts';
import { seed } from '@/lib/core/seed.ts';
import { schemaSql } from '@/lib/db/schema.ts';
import { ensureSchema } from '@/lib/db/mysql.ts';
import { BusinessError } from '@/lib/core/util.ts';
import { clientIp, db, SESSION_COOKIE, setSessionCookie, userAgent } from '@/lib/server/context.ts';

export async function signIn(form: FormData): Promise<void> {
  const loginId = String(form.get('login') ?? '');
  const password = String(form.get('password') ?? '');
  const r = await login(db(), loginId, password, await clientIp(), await userAgent());
  if (!r.ok) redirect(`/login/staff?error=${encodeURIComponent(r.error)}`);
  await setSessionCookie(r.token);
  redirect(r.user.user_type === 'distributor' ? '/portal' : '/dashboard');
}

export async function signOut(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await logout(db(), token);
  jar.delete(SESSION_COOKIE);
  redirect('/login/staff');
}

export async function setLanguage(form: FormData): Promise<void> {
  const loc = asLocale(form.get('locale'));
  (await cookies()).set('gv_locale', loc, { path: '/', maxAge: 365 * 86400, sameSite: 'lax' });
  const back = String(form.get('back') ?? '/dashboard');
  redirect(back.startsWith('/') && !back.startsWith('//') && !back.includes('\\') ? back : '/dashboard');
}

export async function hasAnyUser(): Promise<boolean> {
  try {
    const r = await db().one<{ n: number }>('SELECT COUNT(*) AS n FROM users');
    return Number(r?.n ?? 0) > 0;
  } catch {
    return false; // tables not created yet
  }
}

/** One-time setup: creates tables, loads reference data, creates the owner. Closes itself once an owner exists. */
export async function runSetup(form: FormData): Promise<void> {
  const key = String(form.get('setup_key') ?? '');
  if (!process.env.SETUP_KEY || key !== process.env.SETUP_KEY) redirect('/setup?error=' + encodeURIComponent('Setup key does not match the SETUP_KEY environment variable.'));
  if (await hasAnyUser()) redirect('/login/staff');
  const password = String(form.get('password') ?? '');
  if (password !== String(form.get('password2') ?? '')) redirect('/setup?error=' + encodeURIComponent('Passwords do not match.'));
  let token = '';
  try {
    const d = db();
    const statements = schemaSql('mysql').split(/;\s*\n/).map((s) => s.trim()).filter(Boolean);
    await ensureSchema(d, statements);
    await seed(d);
    await createUser(d, {
      name: String(form.get('name') ?? ''), email: String(form.get('email') ?? ''), phone: String(form.get('phone') ?? ''),
      password, user_type: 'owner',
    });
    const r = await login(d, String(form.get('email') || form.get('phone')), password, await clientIp(), await userAgent());
    if (r.ok) token = r.token;
  } catch (e) {
    console.error('Setup failed', e);
    redirect('/setup?error=' + encodeURIComponent(e instanceof BusinessError ? e.message : `Setup failed: ${(e as Error).message}`));
  }
  if (token) await setSessionCookie(token);
  redirect('/dashboard');
}
