// Company settings (shown on invoices and the website) and website inquiries.
import type { Db } from '../db/types.ts';
import { insert } from '../db/types.ts';
import { audit } from './audit.ts';
import { requirePermission, type User } from './auth.ts';
import { BusinessError, nowLocal } from './util.ts';

/** Settings the owner may edit from the Settings page, with their limits. */
export const EDITABLE_SETTINGS: Record<string, { label: string; max: number; kind?: 'phone' | 'int' | 'email' }> = {
  company_name: { label: 'Company name', max: 120 },
  company_tagline: { label: 'Tagline', max: 160 },
  company_address: { label: 'Address', max: 300 },
  company_phone: { label: 'Phone', max: 30, kind: 'phone' },
  company_whatsapp: { label: 'WhatsApp number', max: 30, kind: 'phone' },
  company_email: { label: 'Email', max: 120, kind: 'email' },
  website_about: { label: 'About us (website)', max: 3000 },
  expiry_alert_days: { label: 'Expiry alert (days before)', max: 4, kind: 'int' },
};

export async function getSettings(db: Db): Promise<Record<string, string>> {
  const rows = await db.all<{ key_name: string; value: string | null }>('SELECT key_name, value FROM settings');
  return Object.fromEntries(rows.map((r) => [r.key_name, r.value ?? '']));
}

export async function updateSettings(db: Db, actor: User, values: Record<string, string>): Promise<void> {
  await requirePermission(db, actor, 'settings.edit');
  const clean: Record<string, string> = {};
  for (const [k, raw] of Object.entries(values)) {
    const def = EDITABLE_SETTINGS[k];
    if (!def) continue;
    const v = String(raw ?? '').trim();
    if (v.length > def.max) throw new BusinessError('too_long', `${def.label} is too long.`);
    if (def.kind === 'phone' && v && !/^\+?[0-9 -]{7,20}$/.test(v)) throw new BusinessError('invalid', `${def.label} should be a phone number, e.g. 070 123 4567.`);
    if (def.kind === 'email' && v && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) throw new BusinessError('invalid', `${def.label} is not a valid email.`);
    if (def.kind === 'int' && (!/^\d+$/.test(v) || Number(v) < 1 || Number(v) > 3650)) throw new BusinessError('invalid', `${def.label} must be a number of days.`);
    clean[k] = v;
  }
  const old = await getSettings(db);
  await db.tx(async (tx) => {
    const now = nowLocal();
    for (const [k, v] of Object.entries(clean)) {
      const r = await tx.run('UPDATE settings SET value = ?, updated_at = ? WHERE key_name = ?', [v, now, k]);
      if (r.changes === 0) await insert(tx, 'settings', { key_name: k, value: v, updated_at: now });
    }
    await audit(tx, actor.id, 'settings.updated', 'settings', null, Object.fromEntries(Object.keys(clean).map((k) => [k, old[k] ?? ''])), clean);
  });
}

/**
 * Phone number to WhatsApp international form (digits only).
 * Afghanistan: 070 123 4567 or +93 70 123 4567 → 93701234567.
 * Pakistani numbers (+92 / 03XX…) are also accepted for cross-border customers.
 */
export function whatsappNumber(phone: string): string | null {
  let d = phone.replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('0') && d.length === 10) d = '93' + d.slice(1); // Afghan mobile 07XXXXXXXX
  if (d.startsWith('0') && d.length === 11) d = '92' + d.slice(1); // Pakistani mobile 03XXXXXXXXX
  if (/^93\d{9}$/.test(d) || /^92\d{10}$/.test(d)) return d;
  return null;
}

export async function createInquiry(db: Db, input: { name: string; phone: string; city?: string; message?: string; product?: string }): Promise<number> {
  const name = input.name.trim().slice(0, 120);
  const phone = input.phone.trim().slice(0, 30);
  if (!name) throw new BusinessError('required', 'Please enter your name.');
  if (!/^\+?[0-9 -]{7,20}$/.test(phone)) throw new BusinessError('invalid', 'Please enter a valid phone number.');
  const message = (input.message ?? '').trim().slice(0, 2000);
  // Simple flood guard: at most 5 inquiries from one phone number per day.
  const since = nowLocal().slice(0, 10) + ' 00:00:00';
  const recent = await db.one<{ n: number }>('SELECT COUNT(*) AS n FROM inquiries WHERE phone = ? AND created_at >= ?', [phone, since]);
  if (Number(recent?.n ?? 0) >= 5) throw new BusinessError('too_many', 'We already have your messages for today. We will contact you soon.');
  return insert(db, 'inquiries', {
    name, phone, city: input.city?.trim().slice(0, 80) || null, message: message || null,
    items: input.product ? JSON.stringify([input.product.slice(0, 200)]) : null, status: 'new', created_at: nowLocal(),
  });
}
