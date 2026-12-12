import type { Db } from '../db/types.ts';
import { insert } from '../db/types.ts';
import { nowLocal } from './util.ts';

const HIDDEN = new Set(['password', 'password_hash', 'token', 'token_hash']);

function clean(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  return JSON.stringify(v, (k, val) => (HIDDEN.has(k) ? undefined : val));
}

/** Append-only activity log. The application never edits or deletes these rows. */
export async function audit(db: Db, userId: number | null, action: string, subjectType: string | null, subjectId: number | null,
  oldValues: unknown, newValues: unknown, ip: string | null = null): Promise<void> {
  await insert(db, 'activity_log', {
    user_id: userId, action, subject_type: subjectType, subject_id: subjectId,
    old_values: clean(oldValues), new_values: clean(newValues), ip_address: ip, created_at: nowLocal(),
  });
}
