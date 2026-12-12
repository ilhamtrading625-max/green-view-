// Inserts reference data. Safe to run more than once: existing rows are left untouched.
import type { Db } from '../db/types.ts';
import { insert } from '../db/types.ts';
import { CHART_OF_ACCOUNTS, DEFAULT_ROLES, DEFAULT_SETTINGS, EXPENSE_CATEGORIES, guessCategory, PRODUCT_CATEGORIES, NUMBER_SEQUENCES, PERMISSIONS, PROVINCES } from './catalog.ts';
import { nowLocal } from './util.ts';

export async function seed(db: Db): Promise<void> {
  await db.tx(async (tx) => {
    const now = nowLocal();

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

    // One-time switch from the first (Pakistan) setup: remove Pakistani provinces/cities nothing refers to,
    // and move currency and time zone to Afghanistan.
    const keep = new Set(PROVINCES.map(([n]) => n));
    for (const prov of await tx.all<{ id: number; name: string }>('SELECT id, name FROM provinces')) {
      if (keep.has(prov.name)) continue;
      await tx.run(
        `DELETE FROM cities WHERE province_id = ?
           AND id NOT IN (SELECT city_id FROM distributors WHERE city_id IS NOT NULL)
           AND id NOT IN (SELECT city_id FROM customers WHERE city_id IS NOT NULL)
           AND id NOT IN (SELECT city_id FROM warehouses WHERE city_id IS NOT NULL)
           AND id NOT IN (SELECT city_id FROM suppliers WHERE city_id IS NOT NULL)`, [prov.id]);
      const left = await tx.one<{ n: number }>('SELECT COUNT(*) AS n FROM cities WHERE province_id = ?', [prov.id]);
      const used = await tx.one<{ n: number }>('SELECT COUNT(*) AS n FROM distributors WHERE province_id = ?', [prov.id]);
      if (Number(left?.n ?? 0) === 0 && Number(used?.n ?? 0) === 0) await tx.run('DELETE FROM provinces WHERE id = ?', [prov.id]);
    }
    await tx.run("UPDATE settings SET value = 'AFN' WHERE key_name = 'currency' AND value = 'PKR'");
    await tx.run("UPDATE settings SET value = 'Asia/Kabul' WHERE key_name = 'timezone' AND value = 'Asia/Karachi'");
    for (const [name, nameUr] of EXPENSE_CATEGORIES) {
      await tx.run('UPDATE expense_categories SET name_ur = ? WHERE name = ?', [nameUr, name]);
    }

    for (const [name, nameUr, cities] of PROVINCES) {
      let prov = await tx.one<{ id: number }>('SELECT id FROM provinces WHERE name = ?', [name]);
      if (!prov) prov = { id: await insert(tx, 'provinces', { name, name_ur: nameUr }) };
      else await tx.run('UPDATE provinces SET name_ur = ? WHERE id = ?', [nameUr, prov.id]);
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
      const row = await tx.one<{ value: string | null }>('SELECT value FROM settings WHERE key_name = ?', [k]);
      if (!row) {
        await insert(tx, 'settings', { key_name: k, value: v, updated_at: now });
      } else if (k.startsWith('company_') && !String(row.value ?? '').trim() && v) {
        // Company contact details were blank: fill them once (the owner can still change them in Settings).
        await tx.run('UPDATE settings SET value = ?, updated_at = ? WHERE key_name = ?', [v, now, k]);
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
      await insert(tx, 'suppliers', { code: 'BIOCOS', name: 'Biocos Cosmetics (Company)', account_id: ap!.id, is_active: 1, currency: 'PKR', created_at: now, updated_at: now });
    }
    // Biocos bills and is paid in Pakistani rupees; switch it while its account has no entries yet.
    await tx.run(`UPDATE suppliers SET currency = 'PKR' WHERE code = 'BIOCOS' AND currency = 'AFN'
      AND NOT EXISTS (SELECT 1 FROM journal_lines l WHERE l.party_type = 'supplier' AND l.party_id = suppliers.id)`);

    // Product groups, and a first group for every product that has none (owner can change it on the product page).
    for (const name of PRODUCT_CATEGORIES) {
      if (!(await tx.one('SELECT id FROM product_categories WHERE name = ?', [name]))) {
        await insert(tx, 'product_categories', { name, is_active: 1, created_at: now, updated_at: now });
      }
    }
    const catIds = new Map((await tx.all<{ id: number; name: string }>('SELECT id, name FROM product_categories')).map((c) => [c.name, c.id] as const));
    for (const p of await tx.all<{ id: number; name: string }>('SELECT id, name FROM products WHERE category_id IS NULL')) {
      const cid = catIds.get(guessCategory(p.name));
      if (cid) await tx.run('UPDATE products SET category_id = ?, updated_at = ? WHERE id = ?', [cid, now, p.id]);
    }

    // Default fiscal year 1 July – 30 June (kept from the first setup; can be changed by the owner later).
    const y = Number(now.slice(0, 4));
    const start = Number(now.slice(5, 7)) >= 7 ? y : y - 1;
    const fy = `${start}-${String(start + 1).slice(2)}`;
    if (!(await tx.one('SELECT id FROM fiscal_years WHERE name = ?', [fy]))) {
      await insert(tx, 'fiscal_years', { name: fy, start_date: `${start}-07-01`, end_date: `${start + 1}-06-30`, valuation_method: 'batch_fifo', is_closed: 0, created_at: now, updated_at: now });
    }
  });
}
