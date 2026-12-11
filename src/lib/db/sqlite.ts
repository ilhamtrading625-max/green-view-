// SQLite adapter (built into Node 22+). Used by the automated tests only.
import { DatabaseSync } from 'node:sqlite';
import type { Db, Param } from './types.ts';
import { schemaSql } from './schema.ts';

export function sqliteDb(file = ':memory:'): Db {
  return sqliteFromRaw(new DatabaseSync(file));
}

function sqliteFromRaw(raw: DatabaseSync): Db {
  raw.exec('PRAGMA foreign_keys = ON');
  let depth = 0;

  const db: Db = {
    dialect: 'sqlite',
    lock: '',
    async all(sql, params = []) {
      return raw.prepare(sql).all(...(params as Param[])) as any[];
    },
    async one(sql, params = []) {
      return (raw.prepare(sql).get(...(params as Param[])) as any) ?? null;
    },
    async run(sql, params = []) {
      const r = raw.prepare(sql).run(...(params as Param[]));
      return { insertId: Number(r.lastInsertRowid), changes: Number(r.changes) };
    },
    async tx(fn) {
      const sp = `sp${depth}`;
      raw.exec(depth === 0 ? 'BEGIN IMMEDIATE' : `SAVEPOINT ${sp}`);
      depth++;
      try {
        const out = await fn(db);
        depth--;
        raw.exec(depth === 0 ? 'COMMIT' : `RELEASE ${sp}`);
        return out;
      } catch (e) {
        depth--;
        raw.exec(depth === 0 ? 'ROLLBACK' : `ROLLBACK TO ${sp}`);
        throw e;
      }
    },
  };
  return db;
}

/** Fresh in-memory database with the full schema, for tests. */
export function sqliteWithSchema(): Db {
  const raw = new DatabaseSync(':memory:');
  raw.exec(schemaSql('sqlite'));
  return sqliteFromRaw(raw);
}
