// Inserts reference data. Safe to run more than once: existing rows are left untouched.
import type { Db } from '../db/types.ts';
import { insert } from '../db/types.ts';
import { CHART_OF_ACCOUNTS, DEFAULT_ROLES, DEFAULT_SETTINGS, EXPENSE_CATEGORIES, NUMBER_SEQUENCES, PERMISSIONS, PROVINCES } from './catalog.ts';
import { nowPk } from './util.ts';

export async function seed(db: Db): Promise<void> {
  await db.tx(async (tx) => {
    const now = nowPk();

    for (const p of PERMISSIONS) {
      if (!(await tx.one('SELECT id FROM permissions WHERE name = ?', [p.name]))) {
        await insert(tx, 'permissions', { name: p.name, module: p.module, action: p.action, label: p.label, is_sensitive: p.sensitive ? 1 : 0 });
      }
    }

    for (const [name, def] of Object.entries(DEFAULT_ROLES)) {
      let role = await tx.one<{ id: number }>('SELECT id FROM roles WHERE name = ?', [name]);
      if (!role) {
        const id = await insert(tx, 'roles', { name, description: def.description, is_system: def.system ? 1 : 0, created_at: now, updated_at: now });
        for (const perm of def.perms) {
          const p = await tx.one<{ id: number }>('SELECT id FROM permissions WHERE name = ?', [perm]);
          if (!p) throw new Error(`Unknown permission in default role ${name}: ${perm}`);
          await insert(tx, 'role_permissions', { role_id: id, permission_id: p.id });
        }
        role = { id };
      }
    }

    for (const a of CHART_OF_ACCOUNTS) {
      if (await tx.one('SELECT id FROM accounts WHERE code = ?', [a.code])) continue;
      const parent = a.parent ? await tx.one<{ id: number }>('SELECT id FROM accounts WHERE code = ?', [a.parent]) : null;
      await insert(tx, 'accounts', {
        code: a.code, name: a.name, type: a.type, parent_id: parent?.id ?? null, is_group: a.group ? 1 : 0,
        is_system: 1, is_active: 1, party_type: a.party ?? null, created_at: now, updated_at: now,
      });
    }

    for (const [name, nameUr, code] of EXPENSE_CATEGORIES) {
      if (await tx.one('SELECT id FROM expense_categories WHERE name = ?', [name])) continue;
      const acc = await tx.one<{ id: number }>('SELECT id FROM accounts WHERE code = ?', [code]);
      await insert(tx, 'expense_categories', { name, name_ur: nameUr, account_id: acc!.id, is_active: 1, created_at: now, updated_at: now });
    }

    for (const [name, nameUr, cities] of PROVINCES) {
      let prov = await tx.one<{ id: number }>('SELECT id FROM provinces WHERE name = ?', [name]);
      if (!prov) prov = { id: await insert(tx, 'provinces', { name, name_ur: nameUr }) };
      for (const c of cities) {
        if (!(await tx.one('SELECT id FROM cities WHERE province_id = ? AND name = ?', [prov.id, c]))) {
          await insert(tx, 'cities', { province_id: prov.id, name: c });
        }
      }
    }

    for (const [docType, prefix] of NUMBER_SEQUENCES) {
      if (!(await tx.one('SELECT id FROM number_sequences WHERE doc_type = ?', [docType]))) {
        await insert(tx, 'number_sequences', { doc_type: docType, prefix, next_number: 1, padding: 5 });
      }
    }

    for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) {
      if (!(await tx.one('SELECT id FROM settings WHERE key_name = ?', [k]))) {
        await insert(tx, 'settings', { key_name: k, value: v, updated_at: now });
      }
    }

    const warehouses: Array<[string, string, string, number]> = [
      ['MAIN', 'Main Warehouse', 'main', 1],
      ['TRANSIT', 'Goods in Transit', 'transit', 0],
      ['DAMAGED', 'Damaged Stock', 'damaged', 0],
      ['EXPIRED', 'Expired Stock', 'expired', 0],
    ];
    for (const [code, name, kind, sellable] of warehouses) {
      if (!(await tx.one('SELECT id FROM warehouses WHERE code = ?', [code]))) {
        await insert(tx, 'warehouses', { code, name, kind, is_sellable: sellable, is_active: 1, created_at: now, updated_at: now });
      }
    }

    if (!(await tx.one("SELECT id FROM suppliers WHERE code = 'BIOCOS'"))) {
      const ap = await tx.one<{ id: number }>("SELECT id FROM accounts WHERE code = '2100'");
      await insert(tx, 'suppliers', { code: 'BIOCOS', name: 'Biocos Cosmetics (Company)', account_id: ap!.id, is_active: 1, created_at: now, updated_at: now });
    }

    // Pakistan fiscal year: 1 July – 30 June.
    const y = Number(now.slice(0, 4));
    const start = Number(now.slice(5, 7)) >= 7 ? y : y - 1;
    const fy = `${start}-${String(start + 1).slice(2)}`;
    if (!(await tx.one('SELECT id FROM fiscal_years WHERE name = ?', [fy]))) {
      await insert(tx, 'fiscal_years', { name: fy, start_date: `${start}-07-01`, end_date: `${start + 1}-06-30`, valuation_method: 'batch_fifo', is_closed: 0, created_at: now, updated_at: now });
    }
  });
}
