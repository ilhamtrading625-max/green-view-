// Inventory engine: batches, stock balances, movements, FEFO picking, transfers through "in transit".
// Rule: stock_balances always equals the sum of stock_movements for the same product/batch/location.
import type { Db } from '../db/types.ts';
import { insert, update } from '../db/types.ts';
import { assertDate, BusinessError, nowLocal, r3, r4 } from './util.ts';

export interface MoveCtx {
  date: string;
  type: string;           // purchase | sale | dispatch_out | transit_in | transfer_out | ...
  refType: string;
  refId: number;
  userId: number | null;
  notes?: string;
  source?: 'live' | 'historical' | 'opening';
  importBatchId?: number | null;
  /** Explicit owner approval to go below zero (logged by the caller). */
  allowNegative?: boolean;
}

export interface Allocation { batchId: number; qty: number; unitCost: number; expiry: string | null; batchNo: string }

export async function warehouseByCode(db: Db, code: string): Promise<number> {
  const w = await db.one<{ id: number }>('SELECT id FROM warehouses WHERE code = ?', [code]);
  if (!w) throw new BusinessError('no_warehouse', `Warehouse ${code} not found.`);
  return w.id;
}

/** Create the batch if new; if it already exists, its unit cost becomes the weighted average of stock on hand and the new receipt. */
export async function upsertBatch(db: Db, b: {
  productId: number; batchNo: string; mfgDate?: string | null; expiryDate?: string | null; unitCost: number;
  qty: number; receivedDate: string; purchaseItemId?: number | null; userId: number | null; source?: string; importBatchId?: number | null;
}): Promise<number> {
  const batchNo = b.batchNo.trim();
  if (!batchNo) throw new BusinessError('required', 'Batch number is required.');
  if (b.expiryDate) assertDate(b.expiryDate, 'expiry date');
  if (b.mfgDate) assertDate(b.mfgDate, 'manufacturing date');
  if (b.mfgDate && b.expiryDate && b.expiryDate <= b.mfgDate) throw new BusinessError('invalid_date', 'Expiry date must be after manufacturing date.');
  const existing = await db.one<{ id: number; unit_cost: string; expiry_date: string | null }>(
    `SELECT id, unit_cost, expiry_date FROM batches WHERE product_id = ? AND batch_no = ?${db.lock}`, [b.productId, batchNo]);
  const now = nowLocal();
  if (!existing) {
    return insert(db, 'batches', {
      product_id: b.productId, batch_no: batchNo, mfg_date: b.mfgDate ?? null, expiry_date: b.expiryDate ?? null,
      unit_cost: r4(b.unitCost), purchase_invoice_item_id: b.purchaseItemId ?? null, received_date: b.receivedDate,
      source: b.source ?? 'live', import_batch_id: b.importBatchId ?? null, created_by: b.userId, created_at: now, updated_at: now,
    });
  }
  if (b.expiryDate && existing.expiry_date && String(existing.expiry_date).slice(0, 10) !== b.expiryDate) {
    throw new BusinessError('batch_conflict', `Batch ${batchNo} already exists with expiry ${String(existing.expiry_date).slice(0, 10)}.`);
  }
  const onHand = await db.one<{ q: string | null }>('SELECT SUM(quantity) AS q FROM stock_balances WHERE batch_id = ?', [existing.id]);
  const q0 = Math.max(0, Number(onHand?.q ?? 0));
  const c0 = Number(existing.unit_cost);
  const avg = q0 + b.qty > 0 ? (q0 * c0 + b.qty * b.unitCost) / (q0 + b.qty) : b.unitCost;
  await update(db, 'batches', { unit_cost: r4(avg), updated_at: now }, 'id = ?', [existing.id]);
  return existing.id;
}

/** Low-level: add (+) or remove (−) stock for one product/batch/location and record the movement. */
export async function move(db: Db, productId: number, batchId: number, warehouseId: number, qty: number, unitCost: number, ctx: MoveCtx): Promise<number> {
  assertDate(ctx.date, 'movement date');
  const q = r3(qty);
  if (q === 0) throw new BusinessError('zero_qty', 'Quantity cannot be zero.');
  return db.tx(async (tx) => {
    const bal = await tx.one<{ id: number; quantity: string }>(
      `SELECT id, quantity FROM stock_balances WHERE product_id = ? AND batch_id = ? AND warehouse_id = ?${tx.lock}`, [productId, batchId, warehouseId]);
    const current = Number(bal?.quantity ?? 0);
    const next = r3(current + q);
    if (next < 0 && !ctx.allowNegative) {
      const allowed = await tx.one<{ value: string }>("SELECT value FROM settings WHERE key_name = 'allow_negative_stock'");
      if (allowed?.value !== '1') {
        throw new BusinessError('insufficient_stock', `Not enough stock: available ${current}, required ${-q}.`);
      }
    }
    const now = nowLocal();
    if (bal) await update(tx, 'stock_balances', { quantity: next, updated_at: now }, 'id = ?', [bal.id]);
    else await insert(tx, 'stock_balances', { product_id: productId, batch_id: batchId, warehouse_id: warehouseId, quantity: next, updated_at: now });
    return insert(tx, 'stock_movements', {
      movement_date: ctx.date, product_id: productId, batch_id: batchId, warehouse_id: warehouseId, quantity: q,
      unit_cost: r4(unitCost), movement_type: ctx.type, reference_type: ctx.refType, reference_id: ctx.refId,
      notes: ctx.notes?.slice(0, 255) ?? null, source: ctx.source ?? 'live', import_batch_id: ctx.importBatchId ?? null,
      created_by: ctx.userId, created_at: now, updated_at: now,
    });
  });
}

/** Pick batches First-Expiry-First-Out. Batches with no expiry go last; already-expired batches are never picked. */
export async function pickFEFO(db: Db, productId: number, warehouseId: number, qty: number, onDate: string): Promise<Allocation[]> {
  const need = r3(qty);
  if (need <= 0) throw new BusinessError('zero_qty', 'Quantity must be more than zero.');
  const rows = await db.all<{ batch_id: number; quantity: string; unit_cost: string; expiry_date: string | null; batch_no: string }>(
    `SELECT sb.batch_id, sb.quantity, b.unit_cost, b.expiry_date, b.batch_no
       FROM stock_balances sb JOIN batches b ON b.id = sb.batch_id
      WHERE sb.product_id = ? AND sb.warehouse_id = ? AND sb.quantity > 0 AND (b.expiry_date IS NULL OR b.expiry_date >= ?)
      ORDER BY CASE WHEN b.expiry_date IS NULL THEN 1 ELSE 0 END, b.expiry_date, b.received_date, b.id`,
    [productId, warehouseId, onDate]);
  const out: Allocation[] = [];
  let left = need;
  for (const r of rows) {
    if (left <= 0) break;
    const take = r3(Math.min(left, Number(r.quantity)));
    out.push({ batchId: r.batch_id, qty: take, unitCost: Number(r.unit_cost), expiry: r.expiry_date ? String(r.expiry_date).slice(0, 10) : null, batchNo: r.batch_no });
    left = r3(left - take);
  }
  if (left > 0) {
    const available = r3(need - left);
    throw new BusinessError('insufficient_stock', `Not enough saleable stock: available ${available}, required ${need}.`);
  }
  return out;
}

/** Remove stock FEFO from one location. Returns the batches used and their cost (for COGS). */
export async function issueFEFO(db: Db, productId: number, warehouseId: number, qty: number, ctx: MoveCtx): Promise<{ allocations: Allocation[]; cost: number }> {
  return db.tx(async (tx) => {
    const allocations = await pickFEFO(tx, productId, warehouseId, qty, ctx.date);
    let cost = 0;
    for (const a of allocations) {
      await move(tx, productId, a.batchId, warehouseId, -a.qty, a.unitCost, ctx);
      cost += a.qty * a.unitCost;
    }
    return { allocations, cost: Math.round(cost * 100) / 100 };
  });
}

/** Move given allocations from one location to another (both legs recorded). */
export async function relocate(db: Db, productId: number, allocations: Allocation[], fromId: number, toId: number, ctxOut: MoveCtx, ctxIn: MoveCtx): Promise<void> {
  await db.tx(async (tx) => {
    for (const a of allocations) {
      await move(tx, productId, a.batchId, fromId, -a.qty, a.unitCost, ctxOut);
      await move(tx, productId, a.batchId, toId, a.qty, a.unitCost, ctxIn);
    }
  });
}

export async function onHand(db: Db, productId: number, warehouseId?: number): Promise<number> {
  const r = warehouseId
    ? await db.one<{ q: string | null }>('SELECT SUM(quantity) AS q FROM stock_balances WHERE product_id = ? AND warehouse_id = ?', [productId, warehouseId])
    : await db.one<{ q: string | null }>(
      `SELECT SUM(sb.quantity) AS q FROM stock_balances sb JOIN warehouses w ON w.id = sb.warehouse_id
        WHERE sb.product_id = ? AND w.kind IN ('main','branch')`, [productId]);
  return r3(r?.q ?? 0);
}

/** Inventory value at batch cost for the given warehouse kinds. */
export async function stockValue(db: Db, kinds: string[] = ['main', 'branch', 'transit']): Promise<number> {
  const r = await db.one<{ v: string | null }>(
    `SELECT SUM(sb.quantity * b.unit_cost) AS v FROM stock_balances sb JOIN batches b ON b.id = sb.batch_id
       JOIN warehouses w ON w.id = sb.warehouse_id WHERE w.kind IN (${kinds.map(() => '?').join(',')})`, kinds);
  return Math.round(Number(r?.v ?? 0) * 100) / 100;
}

/** Integrity check: every balance must equal the sum of its movements. Returns mismatches (empty = healthy). */
export async function checkIntegrity(db: Db): Promise<Array<{ product_id: number; batch_id: number; warehouse_id: number; balance: number; movements: number }>> {
  const rows = await db.all<{ product_id: number; batch_id: number; warehouse_id: number; balance: string; movements: string | null }>(
    `SELECT sb.product_id, sb.batch_id, sb.warehouse_id, sb.quantity AS balance,
            (SELECT SUM(m.quantity) FROM stock_movements m WHERE m.product_id = sb.product_id AND m.batch_id = sb.batch_id AND m.warehouse_id = sb.warehouse_id) AS movements
       FROM stock_balances sb`);
  return rows
    .map((r) => ({ ...r, balance: r3(r.balance), movements: r3(r.movements ?? 0) }))
    .filter((r) => r.balance !== r.movements);
}
