// Server-only helpers: database, current user, permission guards for pages and actions.
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { ensureColumns, ensureSchema, mysqlDb } from '../db/mysql.ts';
import type { Db } from '../db/types.ts';
import { columnDefs, schemaSql } from '../db/schema.ts';
import { seed } from '../core/seed.ts';
import { asLocale, type Locale } from '../i18n.ts';
import { can, permissionsFor, userFromToken, type User } from '../core/auth.ts';

export const SESSION_COOKIE = 'gv_session';

export function db(): Db {
  return mysqlDb();
}

const g = globalThis as unknown as { __gvUpgrade?: Promise<void> | null };

/**
 * Database that is guaranteed up to date: once per server start, creates any tables added
 * in a newer version and loads new reference data (permissions, settings). Safe to repeat.
 * Does nothing before first-time setup (no users table yet).
 */
export async function dbReady(): Promise<Db> {
  const d = db();
  if (!g.__gvUpgrade) {
    g.__gvUpgrade = (async () => {
      const hasUsers = await d.one("SELECT TABLE_NAME AS t FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users'");
      if (!hasUsers) { g.__gvUpgrade = null; return; }
      const statements = schemaSql('mysql').split(/;\s*\n/).map((s) => s.trim()).filter(Boolean);
      await ensureSchema(d, statements);
      await ensureColumns(d, columnDefs('mysql'));
      await seed(d);
    })().catch((e) => {
      g.__gvUpgrade = null;
      throw e;
    });
  }
  await g.__gvUpgrade;
  return d;
}

export async function currentUser(): Promise<User | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  return userFromToken(await dbReady(), token);
}

/** For pages: sends to /login if signed out, shows "no access" if the permission is missing. */
export async function pageGuard(permission?: string): Promise<{ user: User; perms: Set<string> }> {
  const user = await currentUser();
  if (!user) redirect('/login/staff');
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

export async function locale(): Promise<Locale> {
  return asLocale((await cookies()).get('gv_locale')?.value);
}
