export type Row = Record<string, any>;
export type Param = string | number | null;

/** Database connection used by every business module. MySQL in production, SQLite in tests. */
export interface Db {
  dialect: 'mysql' | 'sqlite';
  all<T = Row>(sql: string, params?: Param[]): Promise<T[]>;
  one<T = Row>(sql: string, params?: Param[]): Promise<T | null>;
  run(sql: string, params?: Param[]): Promise<{ insertId: number; changes: number }>;
  /** Runs fn inside one transaction; any error rolls everything back. Nested calls join the outer transaction. */
  tx<T>(fn: (db: Db) => Promise<T>): Promise<T>;
  /** ' FOR UPDATE' on MySQL (row lock inside a transaction), '' on SQLite. */
  lock: string;
}

const IDENT = /^[a-z_][a-z0-9_]*$/;

export async function insert(db: Db, table: string, data: Row): Promise<number> {
  const cols = Object.keys(data);
  for (const c of [table, ...cols]) if (!IDENT.test(c)) throw new Error(`Invalid identifier: ${c}`);
  const sql = `INSERT INTO ${table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`;
  const r = await db.run(sql, cols.map((c) => normalize(data[c])));
  return r.insertId;
}

export async function update(db: Db, table: string, data: Row, where: string, params: Param[]): Promise<number> {
  const cols = Object.keys(data);
  for (const c of [table, ...cols]) if (!IDENT.test(c)) throw new Error(`Invalid identifier: ${c}`);
  const sql = `UPDATE ${table} SET ${cols.map((c) => `${c} = ?`).join(', ')} WHERE ${where}`;
  const r = await db.run(sql, [...cols.map((c) => normalize(data[c])), ...params]);
  return r.changes;
}

function normalize(v: unknown): Param {
  if (v === undefined || v === null) return null;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'number' || typeof v === 'string') return v;
  if (v instanceof Date) return v.toISOString().slice(0, 19).replace('T', ' ');
  return JSON.stringify(v);
}
