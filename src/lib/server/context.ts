// Server-only helpers: database, current user, permission guards for pages and actions.
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { mysqlDb } from '../db/mysql.ts';
import type { Db } from '../db/types.ts';
import { can, permissionsFor, userFromToken, type User } from '../core/auth.ts';

export const SESSION_COOKIE = 'gv_session';

export function db(): Db {
  return mysqlDb();
}

export async function currentUser(): Promise<User | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  return userFromToken(db(), token);
}

/** For pages: sends to /login if signed out, shows "no access" if the permission is missing. */
export async function pageGuard(permission?: string): Promise<{ user: User; perms: Set<string> }> {
  const user = await currentUser();
  if (!user) redirect('/login');
  // Distributor logins never see head-office pages.
  if (user.user_type === 'distributor' && !permission?.startsWith('portal.')) redirect('/portal');
  if (permission && !(await can(db(), user, permission))) redirect('/no-access');
  return { user, perms: await permissionsFor(db(), user.id) };
}

export async function clientIp(): Promise<string> {
  const h = await headers();
  return (h.get('x-forwarded-for')?.split(',')[0] ?? h.get('x-real-ip') ?? '0.0.0.0').trim();
}

export async function userAgent(): Promise<string> {
  return (await headers()).get('user-agent') ?? '';
}

export async function setSessionCookie(token: string): Promise<void> {
  const h = await headers();
  const secure = (h.get('x-forwarded-proto') ?? 'https') === 'https';
  (await cookies()).set(SESSION_COOKIE, token, { httpOnly: true, secure, sameSite: 'lax', path: '/', maxAge: 12 * 3600 });
}

export async function locale(): Promise<'en' | 'ur'> {
  const v = (await cookies()).get('gv_locale')?.value;
  return v === 'ur' ? 'ur' : 'en';
}
