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

/** Current date-time in Pakistan Standard Time, as 'YYYY-MM-DD HH:MM:SS'. */
export function nowPk(): string {
  const d = new Date(Date.now() + 5 * 3600 * 1000);
  return d.toISOString().slice(0, 19).replace('T', ' ');
}

export function todayPk(): string {
  return nowPk().slice(0, 10);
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

/** Short form for small tiles: 18.4 lakh, 1.2 crore, or plain Rs below one lakh. */
export function lakh(v: unknown): string {
  const n = Number(v ?? 0);
  const a = Math.abs(n);
  const sign = n < 0 ? '-' : '';
  if (a >= 1e7) return `${sign}${(a / 1e7).toFixed(1)} crore`;
  if (a >= 1e5) return `${sign}${(a / 1e5).toFixed(1)} lakh`;
  return sign + pkr(Math.round(a)).replace(/\.00$/, '');
}

/** PKR with South Asian grouping: Rs 12,34,567.00 */
export function pkr(v: unknown, symbol = true): string {
  const n = Number(v ?? 0);
  const neg = n < 0;
  const [int, dec] = Math.abs(n).toFixed(2).split('.');
  let s = int;
  if (int.length > 3) {
    const last3 = int.slice(-3);
    const rest = int.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
    s = `${rest},${last3}`;
  }
  return `${neg ? '-' : ''}${symbol ? 'Rs ' : ''}${s}.${dec}`;
}
