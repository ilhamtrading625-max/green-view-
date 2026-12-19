// Money, quantity and date helpers. Money is calculated in whole paisa to avoid rounding errors.

export class BusinessError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
    this.name = 'BusinessError';
  }
}

export const toPaisa = (v: unknown): number => Math.round(Number(v ?? 0) * 100);
export const fromPaisa = (p: number): number => p / 100;
/** Round to 2 decimals (money). */
export const r2 = (v: unknown): number => Math.round(Number(v ?? 0) * 100) / 100;
/** Round to 3 decimals (quantity). */
export const r3 = (v: unknown): number => Math.round(Number(v ?? 0) * 1000) / 1000;
/** Round to 4 decimals (unit cost). */
export const r4 = (v: unknown): number => Math.round(Number(v ?? 0) * 10000) / 10000;

/** Business time zone: Afghanistan Time (Asia/Kabul, UTC+4:30, no daylight saving). */
export const TZ_OFFSET_MINUTES = 270;
export const TZ_NAME = 'Asia/Kabul';

/** Currency used for all amounts. */
export const CURRENCY = 'AFN';

/** Current date-time in Afghanistan, as 'YYYY-MM-DD HH:MM:SS'. */
export function nowLocal(): string {
  const d = new Date(Date.now() + TZ_OFFSET_MINUTES * 60 * 1000);
  return d.toISOString().slice(0, 19).replace('T', ' ');
}

export function todayLocal(): string {
  return nowLocal().slice(0, 10);
}

export function assertDate(v: string, field = 'date'): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v + 'T00:00:00Z'))) {
    throw new BusinessError('invalid_date', `Invalid ${field}: ${v}`);
  }
  const [y, m, d] = v.split('-').map(Number);
  const back = new Date(Date.UTC(y, m - 1, d));
  if (back.getUTCMonth() !== m - 1 || back.getUTCDate() !== d) throw new BusinessError('invalid_date', `Invalid ${field}: ${v}`);
  return v;
}

/** Amount in Afghani with thousands grouping: AFN 1,234,567.00 */
/** Money for reading: whole rupees/afghanis only (paisa are dropped, rounded), e.g. "AFN 1,234,568". */
export function amt(v: unknown, symbol = true): string {
  const n = Math.round(Number(v ?? 0));
  const grouped = Math.abs(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${n < 0 ? '-' : ''}${symbol ? CURRENCY + ' ' : ''}${grouped}`;
}

/** Unit prices and rates keep up to 2 decimals (69.6 stays 69.6), e.g. "AFN 69.6". */
export function amtRate(v: unknown, symbol = true): string {
  const n = Number(v ?? 0);
  const [int, dec] = Math.abs(n).toFixed(2).split('.');
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const d = dec.replace(/0+$/, '');
  return `${n < 0 ? '-' : ''}${symbol ? CURRENCY + ' ' : ''}${grouped}${d ? '.' + d : ''}`;
}
