// Passwords, sessions, login rate limiting and role-based permissions.
import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import type { Db } from '../db/types.ts';
import { insert, update } from '../db/types.ts';
import { audit } from './audit.ts';
import { BusinessError, nowLocal } from './util.ts';

const MAX_FAILS = 5;
const LOCK_MINUTES = 15;
const SESSION_HOURS = 12;
const API_DAYS = 30;

function scrypt(pw: string, salt: Buffer): Promise<Buffer> {
  return new Promise((res, rej) => scryptCb(pw, salt, 64, { N: 16384, r: 8, p: 1 }, (e, k) => (e ? rej(e) : res(k))));
}

export async function hashPassword(pw: string): Promise<string> {
  if (pw.length < 8) throw new BusinessError('weak_password', 'Password must be at least 8 characters.');
  const salt = randomBytes(16);
  const key = await scrypt(pw, salt);
  return `scrypt$16384$${salt.toString('base64')}$${key.toString('base64')}`;
}

export async function verifyPassword(pw: string, stored: string): Promise<boolean> {
  const [alg, , salt, key] = stored.split('$');
  if (alg !== 'scrypt' || !salt || !key) return false;
  const expected = Buffer.from(key, 'base64');
  const got = await scrypt(pw, Buffer.from(salt, 'base64'));
  return got.length === expected.length && timingSafeEqual(got, expected);
}

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

function addMinutes(ts: string, m: number): string {
  const d = new Date(ts.replace(' ', 'T') + 'Z');
  return new Date(d.getTime() + m * 60000).toISOString().slice(0, 19).replace('T', ' ');
}

export interface User {
  id: number; name: string; email: string | null; phone: string | null; user_type: 'owner' | 'employee' | 'distributor';
  distributor_id: number | null; status: string; locale: string;
}

export async function createUser(db: Db, data: {
  name: string; email?: string | null; phone?: string | null; password: string;
  user_type: User['user_type']; distributor_id?: number | null; roles?: string[]; createdBy?: number | null;
}): Promise<number> {
  const email = data.email?.trim().toLowerCase() || null;
  const phone = data.phone?.trim() || null;
  if (!data.name.trim()) throw new BusinessError('required', 'Name is required.');
  if (!email && !phone) throw new BusinessError('required', 'Email or phone is required for login.');
  if (data.user_type === 'distributor' && !data.distributor_id) throw new BusinessError('required', 'Distributor user must be linked to a distributor.');
  if (data.user_type === 'owner' && (await db.one("SELECT id FROM users WHERE user_type = 'owner'"))) {
    throw new BusinessError('owner_exists', 'There can be only one owner account.');
  }
  const hash = await hashPassword(data.password);
  return db.tx(async (tx) => {
    if (email && (await tx.one('SELECT id FROM users WHERE email = ?', [email]))) throw new BusinessError('duplicate', 'Email already in use.');
    if (phone && (await tx.one('SELECT id FROM users WHERE phone = ?', [phone]))) throw new BusinessError('duplicate', 'Phone already in use.');
    const now = nowLocal();
    const id = await insert(tx, 'users', {
      name: data.name.trim(), email, phone, password_hash: hash, user_type: data.user_type,
      distributor_id: data.user_type === 'distributor' ? data.distributor_id : null,
      status: 'active', locale: 'en', password_changed_at: now, created_by: data.createdBy ?? null, created_at: now, updated_at: now,
    });
    const roles = data.user_type === 'distributor' ? ['Distributor'] : (data.roles ?? []);
    for (const r of roles) {
      const role = await tx.one<{ id: number }>('SELECT id FROM roles WHERE name = ?', [r]);
      if (!role) throw new BusinessError('no_role', `Role not found: ${r}`);
      await insert(tx, 'user_roles', { user_id: id, role_id: role.id });
    }
    await audit(tx, data.createdBy ?? null, 'user.created', 'users', id, null, { name: data.name, user_type: data.user_type, roles });
    return id;
  });
}

export async function login(db: Db, loginId: string, password: string, ip: string, ua = '', kind: 'web' | 'api' = 'web'):
  Promise<{ ok: true; token: string; user: User } | { ok: false; error: string }> {
  const lid = loginId.trim().toLowerCase();
  const now = nowLocal();
  const since = addMinutes(now, -LOCK_MINUTES);
  const fails = await db.one<{ n: number }>(
    'SELECT COUNT(*) AS n FROM login_logs WHERE success = 0 AND (login = ? OR ip_address = ?) AND created_at >= ?', [lid, ip, since]);
  const log = (uid: number | null, ok: boolean, reason: string) =>
    insert(db, 'login_logs', { user_id: uid, login: lid.slice(0, 150), ip_address: ip.slice(0, 45), user_agent: ua.slice(0, 255), success: ok ? 1 : 0, reason, created_at: now });

  if (Number(fails?.n ?? 0) >= MAX_FAILS) {
    await log(null, false, 'locked');
    return { ok: false, error: `Too many failed attempts. Try again in ${LOCK_MINUTES} minutes.` };
  }
  const u = await db.one<User & { password_hash: string }>('SELECT * FROM users WHERE email = ? OR phone = ? LIMIT 1', [lid, lid]);
  if (!u || !(await verifyPassword(password, u.password_hash))) {
    await log(u?.id ?? null, false, 'bad_credentials');
    return { ok: false, error: 'Incorrect login or password.' };
  }
  if (u.status !== 'active') {
    await log(u.id, false, 'suspended');
    return { ok: false, error: 'This account is suspended. Contact the owner.' };
  }
  if (u.user_type === 'distributor') {
    const d = await db.one<{ status: string }>('SELECT status FROM distributors WHERE id = ?', [u.distributor_id]);
    if (!d || d.status !== 'active') {
      await log(u.id, false, 'distributor_suspended');
      return { ok: false, error: 'This distributor account is suspended. Contact head office.' };
    }
  }
  const token = randomBytes(32).toString('base64url');
  await insert(db, 'sessions', {
    token_hash: sha256(token), user_id: u.id, kind, ip_address: ip.slice(0, 45), user_agent: ua.slice(0, 255),
    created_at: now, last_seen_at: now, expires_at: addMinutes(now, kind === 'api' ? API_DAYS * 1440 : SESSION_HOURS * 60),
  });
  await update(db, 'users', { last_login_at: now }, 'id = ?', [u.id]);
  await log(u.id, true, 'ok');
  const { password_hash: _, ...user } = u;
  return { ok: true, token, user };
}

/** Resolve a session token to an active user, or null. */
export async function userFromToken(db: Db, token: string | undefined | null): Promise<User | null> {
  if (!token) return null;
  const now = nowLocal();
  const s = await db.one<{ id: number; user_id: number; expires_at: string }>('SELECT id, user_id, expires_at FROM sessions WHERE token_hash = ?', [sha256(token)]);
  if (!s || s.expires_at < now) return null;
  const u = await db.one<User & { password_hash?: string }>(
    'SELECT id, name, email, phone, user_type, distributor_id, status, locale FROM users WHERE id = ?', [s.user_id]);
  if (!u || u.status !== 'active') return null;
  if (u.user_type === 'distributor') {
    const d = await db.one<{ status: string }>('SELECT status FROM distributors WHERE id = ?', [u.distributor_id]);
    if (!d || d.status !== 'active') return null;
  }
  await db.run('UPDATE sessions SET last_seen_at = ? WHERE id = ?', [now, s.id]);
  return u;
}

export async function logout(db: Db, token: string): Promise<void> {
  await db.run('DELETE FROM sessions WHERE token_hash = ?', [sha256(token)]);
}

/** Change password and sign the user out everywhere. */
export async function changePassword(db: Db, userId: number, newPassword: string, actorId: number | null): Promise<void> {
  const hash = await hashPassword(newPassword);
  await db.tx(async (tx) => {
    await update(tx, 'users', { password_hash: hash, password_changed_at: nowLocal(), updated_at: nowLocal() }, 'id = ?', [userId]);
    await tx.run('DELETE FROM sessions WHERE user_id = ?', [userId]);
    await audit(tx, actorId, 'user.password_changed', 'users', userId, null, null);
  });
}

export async function setUserStatus(db: Db, userId: number, status: 'active' | 'suspended', actorId: number): Promise<void> {
  const u = await db.one<{ user_type: string; status: string }>('SELECT user_type, status FROM users WHERE id = ?', [userId]);
  if (!u) throw new BusinessError('not_found', 'User not found.');
  if (u.user_type === 'owner') throw new BusinessError('forbidden', 'The owner account cannot be suspended.');
  await db.tx(async (tx) => {
    await update(tx, 'users', { status, updated_at: nowLocal() }, 'id = ?', [userId]);
    if (status === 'suspended') await tx.run('DELETE FROM sessions WHERE user_id = ?', [userId]);
    await audit(tx, actorId, `user.${status}`, 'users', userId, { status: u.status }, { status });
  });
}

// ───────── Permissions ─────────

/** Effective permissions = role permissions + individual "allow" − individual "deny". Owner has all. */
export async function permissionsFor(db: Db, userId: number): Promise<Set<string>> {
  const u = await db.one<{ user_type: string }>('SELECT user_type FROM users WHERE id = ?', [userId]);
  if (!u) return new Set();
  if (u.user_type === 'owner') return new Set((await db.all<{ name: string }>('SELECT name FROM permissions')).map((r) => r.name));
  const fromRoles = await db.all<{ name: string }>(
    `SELECT DISTINCT p.name FROM permissions p
       JOIN role_permissions rp ON rp.permission_id = p.id
       JOIN user_roles ur ON ur.role_id = rp.role_id
      WHERE ur.user_id = ?`, [userId]);
  const set = new Set(fromRoles.map((r) => r.name));
  const overrides = await db.all<{ name: string; effect: string }>(
    'SELECT p.name, up.effect FROM user_permissions up JOIN permissions p ON p.id = up.permission_id WHERE up.user_id = ?', [userId]);
  for (const o of overrides) (o.effect === 'allow' ? set.add(o.name) : set.delete(o.name));
  // A distributor login can never hold head-office permissions; staff can never hold portal permissions.
  for (const p of [...set]) {
    const portal = p.startsWith('portal.');
    if ((u.user_type === 'distributor') !== portal) set.delete(p);
  }
  return set;
}

export async function can(db: Db, user: User | null, permission: string): Promise<boolean> {
  if (!user || user.status !== 'active') return false;
  if (user.user_type === 'owner') return true;
  return (await permissionsFor(db, user.id)).has(permission);
}

/** Throws if the user lacks the permission. Use at the start of every server action. */
export async function requirePermission(db: Db, user: User | null, permission: string): Promise<User> {
  if (!user) throw new BusinessError('unauthenticated', 'Please sign in.');
  if (!(await can(db, user, permission))) {
    await audit(db, user.id, 'access_denied', 'permission', null, null, { permission });
    throw new BusinessError('forbidden', 'You do not have permission for this action.');
  }
  return user;
}

/** Set a user's roles and individual overrides in one step (owner / users.manage only). */
export async function setUserAccess(db: Db, actor: User, userId: number, roles: string[], overrides: Record<string, 'allow' | 'deny'>): Promise<void> {
  await requirePermission(db, actor, 'users.manage');
  const target = await db.one<{ user_type: string }>('SELECT user_type FROM users WHERE id = ?', [userId]);
  if (!target) throw new BusinessError('not_found', 'User not found.');
  if (target.user_type === 'owner') throw new BusinessError('forbidden', 'Owner access cannot be changed.');
  if (actor.user_type !== 'owner' && userId === actor.id) throw new BusinessError('forbidden', 'You cannot change your own access.');
  await db.tx(async (tx) => {
    const before = await permissionsFor(tx, userId);
    await tx.run('DELETE FROM user_roles WHERE user_id = ?', [userId]);
    await tx.run('DELETE FROM user_permissions WHERE user_id = ?', [userId]);
    for (const r of roles) {
      const role = await tx.one<{ id: number }>('SELECT id FROM roles WHERE name = ?', [r]);
      if (!role) throw new BusinessError('no_role', `Role not found: ${r}`);
      await insert(tx, 'user_roles', { user_id: userId, role_id: role.id });
    }
    for (const [perm, effect] of Object.entries(overrides)) {
      const p = await tx.one<{ id: number }>('SELECT id FROM permissions WHERE name = ?', [perm]);
      if (!p) throw new BusinessError('no_permission', `Unknown permission: ${perm}`);
      await insert(tx, 'user_permissions', { user_id: userId, permission_id: p.id, effect });
    }
    const after = await permissionsFor(tx, userId);
    await audit(tx, actor.id, 'user.access_changed', 'users', userId, { permissions: [...before].sort() }, { roles, permissions: [...after].sort() });
  });
}
