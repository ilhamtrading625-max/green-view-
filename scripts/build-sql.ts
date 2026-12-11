// Writes database/schema.sql and database/seed.sql for MySQL / phpMyAdmin.
// Run: npm run build:sql
import { writeFileSync } from 'node:fs';
import { schemaSql, SCHEMA_VERSION } from '../src/lib/db/schema.ts';
import { sqliteWithSchema } from '../src/lib/db/sqlite.ts';
import { seed } from '../src/lib/core/seed.ts';

const header = (what: string) =>
  `-- Green View Trading Ltd – Business Management System\n-- ${what}\n-- Schema version ${SCHEMA_VERSION}. Import in phpMyAdmin into an EMPTY database.\n\n`;

writeFileSync('database/schema.sql', header('Database structure (tables and indexes)') + schemaSql('mysql') + '\n');

// Produce seed INSERTs by running the real seed code against a scratch database.
const db = sqliteWithSchema();
await seed(db);
const seedTables = ['permissions', 'roles', 'role_permissions', 'accounts', 'expense_categories', 'provinces', 'cities',
  'number_sequences', 'settings', 'warehouses', 'suppliers', 'fiscal_years'];
const esc = (v: unknown) => (v === null || v === undefined ? 'NULL' : typeof v === 'number' || typeof v === 'bigint' ? String(v) : `'${String(v).replace(/\\/g, '\\\\').replace(/'/g, "''")}'`);
let out = header('Reference data: permissions, roles, chart of accounts, provinces, cities, settings') + 'SET NAMES utf8mb4;\nSET FOREIGN_KEY_CHECKS = 0;\n\n';
for (const t of seedTables) {
  const rows = await db.all(`SELECT * FROM ${t} ORDER BY id`);
  if (!rows.length) continue;
  const cols = Object.keys(rows[0]);
  out += `INSERT INTO ${t} (${cols.join(', ')}) VALUES\n` + rows.map((r) => `  (${cols.map((c) => esc(r[c])).join(', ')})`).join(',\n') + ';\n\n';
}
out += 'SET FOREIGN_KEY_CHECKS = 1;\n';
writeFileSync('database/seed.sql', out);
console.log('Wrote database/schema.sql and database/seed.sql');
