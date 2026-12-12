// MySQL adapter for Hostinger (uses the mysql2 package, installed by Hostinger during build).
import { createPool, type Pool, type PoolConnection, type ResultSetHeader } from 'mysql2/promise';
import type { Db, Param } from './types.ts';

function wrap(conn: Pool | PoolConnection, pool: Pool, inTx: boolean): Db {
  const db: Db = {
    dialect: 'mysql',
    lock: ' FOR UPDATE',
    async all(sql, params = []) {
      const [rows] = await conn.query(sql, params as Param[]);
      return rows as any[];
    },
    async one(sql, params = []) {
      const [rows] = await conn.query(sql, params as Param[]);
      return ((rows as any[])[0] as any) ?? null;
    },
    async run(sql, params = []) {
      const [r] = await conn.query(sql, params as Param[]);
      const h = r as ResultSetHeader;
      return { insertId: Number(h.insertId ?? 0), changes: Number(h.affectedRows ?? 0) };
    },
    async tx(fn) {
      if (inTx) return fn(db);
      const c = await pool.getConnection();
      try {
        await c.beginTransaction();
        const out = await fn(wrap(c, pool, true));
        await c.commit();
        return out;
      } catch (e) {
        await c.rollback();
        throw e;
      } finally {
        c.release();
      }
    },
  };
  return db;
}

const g = globalThis as unknown as { __gvPool?: Pool };

export function mysqlDb(): Db {
  if (!g.__gvPool) {
    if (!process.env.DB_NAME || !process.env.DB_USER) {
      throw new Error('Database is not configured. Set DB_HOST, DB_NAME, DB_USER and DB_PASSWORD in the Hostinger environment variables.');
    }
    g.__gvPool = createPool({
      host: process.env.DB_HOST ?? 'localhost',
      port: Number(process.env.DB_PORT ?? 3306),
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
      database: process.env.DB_NAME,
      connectionLimit: 5,
      timezone: '+04:30',
      dateStrings: true,
      charset: 'utf8mb4',
      multipleStatements: false,
    });
  }
  return wrap(g.__gvPool, g.__gvPool, false);
}

/** Creates any missing tables (used by the one-time setup page). */
export async function ensureSchema(pooled: Db, statements: string[]): Promise<number> {
  // Run on one connection so the FOREIGN_KEY_CHECKS setting applies to every statement.
  return pooled.tx((db) => createMissing(db, statements));
}

async function createMissing(db: Db, statements: string[]): Promise<number> {
  const existing = await db.all<{ t: string }>('SELECT TABLE_NAME AS t FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE()');
  const have = new Set(existing.map((r) => r.t.toLowerCase()));
  let created = 0;
  await db.run('SET FOREIGN_KEY_CHECKS = 0');
  try {
    let skipTable = false;
    for (const stmt of statements) {
      const m = /^CREATE TABLE (\w+)/.exec(stmt);
      if (m) {
        skipTable = have.has(m[1].toLowerCase());
        if (skipTable) continue;
        created++;
      } else if (skipTable && stmt.startsWith('CREATE INDEX')) {
        continue; // indexes of an existing table already exist
      }
      if (stmt.startsWith('SET ')) continue;
      await db.run(stmt.replace(/;$/, ''));
    }
  } finally {
    await db.run('SET FOREIGN_KEY_CHECKS = 1');
  }
  return created;
}

/** Adds columns that a newer version introduced to tables that already exist (MySQL). */
export async function ensureColumns(db: Db, defs: Array<{ table: string; name: string; sql: string }>): Promise<number> {
  const rows = await db.all<{ t: string; c: string }>(
    'SELECT TABLE_NAME AS t, COLUMN_NAME AS c FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE()');
  const have = new Set(rows.map((r) => `${r.t.toLowerCase()}.${r.c.toLowerCase()}`));
  const tablesPresent = new Set(rows.map((r) => r.t.toLowerCase()));
  let added = 0;
  for (const d of defs) {
    if (!tablesPresent.has(d.table) || have.has(`${d.table}.${d.name}`)) continue;
    if (!/^[a-z_][a-z0-9_]*$/.test(d.table)) continue;
    await db.run(`ALTER TABLE ${d.table} ADD COLUMN ${d.sql}`);
    added++;
  }
  return added;
}
