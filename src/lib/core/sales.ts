// Head-office sales: invoice (cash, credit or part-paid), FEFO stock out with batch cost, returns.
// Posting of a sale:  Dr Cash (paid) + Dr Customer Receivables (unpaid) + Dr Discounts Allowed = Cr Sales - Retail (gross)
//                     Dr Cost of Goods Sold = Cr Inventory (batch cost)
import type { Db, Param } from '../db/types.ts';
import { insert, update } from '../db/types.ts';
import { audit } from './audit.ts';
import { can, requirePermission, type User } from './auth.ts';
import { ACC } from './catalog.ts';
import { issueFEFO, move, warehouseByCode } from './inventory.ts';
import { postJournal, type JournalLine } from './ledger.ts';
import { nextNumber } from './numbering.ts';
import { assertDate, BusinessError, fromPaisa, nowLocal, r3, toPaisa } from './util.ts';

export interface SaleLineInput { productId: number; qty: number; price: number }
export interface SaleInput {
  date: string; customerId?: number | null; customerName?: string; customerPhone?: string;
  items: SaleLineInput[]; discount?: number; paid: number; notes?: string;
}

const P = (v: number) => fromPaisa(toPaisa(v));

export async function createSale(db: Db, actor: User, input: SaleInput): Promise<number> {
  await requirePermission(db, actor, 'sales.create');
  assertDate(input.date, 'sale date');
  const items = input.items.filter((i) => i.productId && Number(i.qty) > 0);
  if (!items.length) throw new BusinessError('required', 'Add at least one product.');
  const discount = P(Math.max(0, Number(input.discount ?? 0)));
  const paid = P(Math.max(0, Number(input.paid ?? 0)));
  if (discount > 0 && !(await can(db, actor, 'sales.discount'))) throw new BusinessError('forbidden', 'You are not allowed to give a discount.');
  const mayOverride = await can(db, actor, 'sales.price_override');

  return db.tx(async (tx) => {
    const now = nowLocal();
    const wh = await warehouseByCode(tx, 'MAIN');
    let customerId = input.customerId ? Number(input.customerId) : null;
    let customer: { id: number; name: string; phone: string | null } | null = null;
    if (customerId) {
      customer = (await tx.one<{ id: number; name: string; phone: string | null }>('SELECT id, name, phone FROM customers WHERE id = ?', [customerId])) ?? null;
      if (!customer) throw new BusinessError('not_found', 'Customer not found.');
    }
    const priced: Array<SaleLineInput & { listPrice: number; name: string }> = [];
    for (const i of items) {
      const p = await tx.one<{ id: number; name: string; retail_price: string; status: string }>('SELECT id, name, retail_price, status FROM products WHERE id = ?', [i.productId]);
      if (!p) throw new BusinessError('not_found', 'Product not found.');
      const listPrice = Number(p.retail_price);
      const price = P(Number(i.price));
      if (!(price > 0)) throw new BusinessError('invalid_price', `Enter a price for ${p.name}.`);
      if (price < listPrice && !mayOverride) throw new BusinessError('forbidden', `You are not allowed to sell ${p.name} below its price.`);
      priced.push({ productId: p.id, qty: r3(i.qty), price, listPrice, name: p.name });
    }
    const subtotal = fromPaisa(priced.reduce((s, i) => s + Math.round(toPaisa(i.price) * i.qty), 0));
    if (discount > subtotal) throw new BusinessError('invalid_discount', 'The discount is more than the bill.');
    const total = P(subtotal - discount);
    if (paid > total) throw new BusinessError('invalid_paid', 'Paid amount is more than the bill total.');
    const unpaid = P(total - paid);
    if (unpaid > 0 && !customerId) throw new BusinessError('customer_required', 'Choose the customer for a credit (unpaid) sale.');

    const invoiceNo = await nextNumber(tx, 'sales_invoice');
    const id = await insert(tx, 'sales_invoices', {
      invoice_no: invoiceNo, invoice_date: input.date, customer_id: customerId,
      customer_name: customer?.name ?? (input.customerName?.trim().slice(0, 150) || null),
      customer_phone: customer?.phone ?? ((input.customerPhone ?? '').replace(/[^\d+]/g, '').slice(0, 30) || null),
      warehouse_id: wh, salesperson_id: actor.id, sale_channel: 'retail',
      subtotal, discount, delivery_charges: 0, total, cost_total: 0, status: 'posted', journal_entry_id: null,
      notes: input.notes?.trim().slice(0, 2000) || null, source: 'live', created_by: actor.id, created_at: now, updated_at: now,
    });
    let cost = 0;
    for (const i of priced) {
      const { allocations } = await issueFEFO(tx, i.productId, wh, i.qty, { date: input.date, type: 'sale', refType: 'sales_invoice', refId: id, userId: actor.id });
      for (const a of allocations) {
        cost += a.qty * a.unitCost;
        await insert(tx, 'sales_invoice_items', {
          sales_invoice_id: id, product_id: i.productId, batch_id: a.batchId, quantity: a.qty, list_price: i.listPrice, unit_price: i.price,
          discount: 0, line_total: fromPaisa(Math.round(toPaisa(i.price) * a.qty)), unit_cost: a.unitCost,
          price_override_by: i.price !== i.listPrice ? actor.id : null,
        });
      }
    }
    const costTotal = P(cost);
    const party = customerId ? { partyType: 'customer' as const, partyId: customerId } : {};
    const memo = `Sale ${invoiceNo}${customer ? ` · ${customer.name}` : ''}`;
    const lines: JournalLine[] = [
      { account: ACC.cash, debit: paid, description: memo },
      { account: ACC.customerAR, debit: unpaid, description: memo, ...party },
      { account: ACC.discounts, debit: discount, description: memo },
      { account: ACC.salesRetail, credit: subtotal, description: memo },
      { account: ACC.cogs, debit: costTotal, description: memo },
      { account: ACC.inventory, credit: costTotal, description: memo },
    ];
    const je = await postJournal(tx, { date: input.date, memo, sourceType: 'sales_invoice', sourceId: id, userId: actor.id, lines });
    await update(tx, 'sales_invoices', { cost_total: costTotal, journal_entry_id: je }, 'id = ?', [id]);
    await audit(tx, actor.id, 'sale.created', 'sales_invoices', id, null, { invoiceNo, total, paid, discount, items: priced.length });
    return id;
  });
}

export interface SaleItemView { id: number; productId: number; name: string; batchNo: string; expiry: string | null; qty: number; price: number; listPrice: number; lineTotal: number; returned: number }
export interface SaleView {
  id: number; invoiceNo: string; date: string; customerId: number | null; customerName: string | null; customerPhone: string | null;
  subtotal: number; discount: number; total: number; paid: number; unpaid: number; cost: number; returnedTotal: number;
  status: string; notes: string | null; seller: string | null; items: SaleItemView[];
  returns: Array<{ id: number; returnNo: string; date: string; total: number; refund: number }>;
}

export async function getSale(db: Db, actor: User, id: number): Promise<SaleView | null> {
  await requirePermission(db, actor, 'sales.view');
  const s = await db.one<any>(`SELECT s.*, u.name AS seller FROM sales_invoices s LEFT JOIN users u ON u.id = s.salesperson_id WHERE s.id = ?`, [id]);
  if (!s) return null;
  const rows = await db.all<any>(`SELECT i.*, p.name, b.batch_no, b.expiry_date FROM sales_invoice_items i JOIN products p ON p.id = i.product_id
    LEFT JOIN batches b ON b.id = i.batch_id WHERE i.sales_invoice_id = ? ORDER BY i.id`, [id]);
  const back = await db.all<{ product_id: number; batch_id: number; q: string }>(`SELECT ri.product_id, ri.batch_id, SUM(ri.quantity) AS q FROM sales_return_items ri
    JOIN sales_returns r ON r.id = ri.sales_return_id WHERE r.sales_invoice_id = ? AND r.status = 'posted' GROUP BY ri.product_id, ri.batch_id`, [id]);
  const backMap = new Map<string, number>(back.map((b) => [`${b.product_id}|${b.batch_id}`, Number(b.q)]));
  const items: SaleItemView[] = rows.map((r) => {
    const key = `${r.product_id}|${r.batch_id}`;
    const left = backMap.get(key) ?? 0;
    const qty = Number(r.quantity);
    const returned = Math.min(qty, left);
    backMap.set(key, r3(left - returned));
    return { id: r.id, productId: r.product_id, name: r.name, batchNo: r.batch_no ?? '', expiry: r.expiry_date ? String(r.expiry_date).slice(0, 10) : null, qty, price: Number(r.unit_price), listPrice: Number(r.list_price), lineTotal: Number(r.line_total), returned };
  });
  const je = s.journal_entry_id ? await db.one<{ d: string | null }>(`SELECT SUM(l.debit) AS d FROM journal_lines l JOIN accounts a ON a.id = l.account_id WHERE l.journal_entry_id = ? AND a.code = ?`, [s.journal_entry_id, ACC.cash]) : null;
  const paid = Number(je?.d ?? 0);
  const rets = await db.all<any>(`SELECT r.id, r.return_no, r.return_date, r.total, r.journal_entry_id FROM sales_returns r WHERE r.sales_invoice_id = ? AND r.status = 'posted' ORDER BY r.id`, [id]);
  const returns = [];
  for (const r of rets) {
    const c = await db.one<{ c: string | null }>(`SELECT SUM(l.credit) AS c FROM journal_lines l JOIN accounts a ON a.id = l.account_id WHERE l.journal_entry_id = ? AND a.code = ?`, [r.journal_entry_id, ACC.cash]);
    returns.push({ id: r.id, returnNo: r.return_no, date: String(r.return_date).slice(0, 10), total: Number(r.total), refund: Number(c?.c ?? 0) });
  }
  return {
    id: s.id, invoiceNo: s.invoice_no, date: String(s.invoice_date).slice(0, 10), customerId: s.customer_id, customerName: s.customer_name, customerPhone: s.customer_phone,
    subtotal: Number(s.subtotal), discount: Number(s.discount), total: Number(s.total), paid, unpaid: P(Number(s.total) - paid), cost: Number(s.cost_total),
    returnedTotal: P(returns.reduce((a, r) => a + r.total, 0)), status: s.status, notes: s.notes, seller: s.seller, items, returns,
  };
}

export interface SaleRow { id: number; invoiceNo: string; date: string; customer: string | null; total: number; items: number }

export async function listSales(db: Db, actor: User, f: { q?: string; from?: string; to?: string } = {}): Promise<SaleRow[]> {
  await requirePermission(db, actor, 'sales.view');
  const where: string[] = ["s.status = 'posted'"];
  const args: Param[] = [];
  if (f.q?.trim()) { where.push('(s.invoice_no LIKE ? OR s.customer_name LIKE ? OR s.customer_phone LIKE ?)'); const q = `%${f.q.trim()}%`; args.push(q, q, q); }
  if (f.from) { where.push('s.invoice_date >= ?'); args.push(f.from); }
  if (f.to) { where.push('s.invoice_date <= ?'); args.push(f.to); }
  const rows = await db.all<any>(`SELECT s.id, s.invoice_no, s.invoice_date, s.customer_name, s.total, (SELECT COUNT(DISTINCT product_id) FROM sales_invoice_items i WHERE i.sales_invoice_id = s.id) AS n
    FROM sales_invoices s WHERE ${where.join(' AND ')} ORDER BY s.invoice_date DESC, s.id DESC LIMIT 300`, args);
  return rows.map((r) => ({ id: r.id, invoiceNo: r.invoice_no, date: String(r.invoice_date).slice(0, 10), customer: r.customer_name, total: Number(r.total), items: Number(r.n) }));
}

export interface ReturnInput { date: string; items: Array<{ itemId: number; qty: number }>; refund: number; reason?: string }

/** Take goods back from a sale: stock returns to the same batch; money is refunded in cash and/or taken off the customer's account. */
export async function createReturn(db: Db, actor: User, saleId: number, input: ReturnInput): Promise<number> {
  await requirePermission(db, actor, 'sales.create');
  assertDate(input.date, 'return date');
  const sale = await getSale(db, actor, saleId);
  if (!sale) throw new BusinessError('not_found', 'Sale not found.');
  const want = input.items.filter((i) => Number(i.qty) > 0);
  if (!want.length) throw new BusinessError('required', 'Enter the quantity coming back.');
  // Value per piece after the bill discount, so the customer gets back what they really paid.
  const factor = sale.subtotal > 0 ? sale.total / sale.subtotal : 1;
  return db.tx(async (tx) => {
    const now = nowLocal();
    const wh = await warehouseByCode(tx, 'MAIN');
    const lines: Array<{ item: SaleItemView; qty: number; value: number; cost: number }> = [];
    for (const w of want) {
      const item = sale.items.find((i) => i.id === Number(w.itemId));
      if (!item) throw new BusinessError('not_found', 'Item not found on this sale.');
      const qty = r3(w.qty);
      if (qty > r3(item.qty - item.returned)) throw new BusinessError('too_many', `Only ${r3(item.qty - item.returned)} of ${item.name} can come back.`);
      const row = await tx.one<{ batch_id: number; unit_cost: string }>('SELECT batch_id, unit_cost FROM sales_invoice_items WHERE id = ?', [item.id]);
      lines.push({ item, qty, value: P(item.price * qty * factor), cost: P(Number(row!.unit_cost) * qty) });
    }
    const total = P(lines.reduce((s, l) => s + l.value, 0));
    const refund = P(Math.max(0, Number(input.refund ?? 0)));
    if (refund > total) throw new BusinessError('invalid_refund', 'Cash refund is more than the value of the goods returned.');
    const toAccount = P(total - refund);
    if (toAccount > 0 && !sale.customerId) throw new BusinessError('customer_required', 'This was a cash sale with no customer: refund the full amount in cash.');
    const returnNo = await nextNumber(tx, 'sales_return');
    const id = await insert(tx, 'sales_returns', {
      return_no: returnNo, return_date: input.date, sales_invoice_id: sale.id, customer_id: sale.customerId, warehouse_id: wh, total,
      status: 'posted', journal_entry_id: null, reason: input.reason?.trim().slice(0, 2000) || null, source: 'live', created_by: actor.id, created_at: now, updated_at: now,
    });
    let cost = 0;
    for (const l of lines) {
      const row = await tx.one<{ batch_id: number; unit_cost: string }>('SELECT batch_id, unit_cost FROM sales_invoice_items WHERE id = ?', [l.item.id]);
      await move(tx, l.item.productId, row!.batch_id, wh, l.qty, Number(row!.unit_cost), { date: input.date, type: 'sale_return', refType: 'sales_return', refId: id, userId: actor.id });
      await insert(tx, 'sales_return_items', { sales_return_id: id, product_id: l.item.productId, batch_id: row!.batch_id, quantity: l.qty, unit_price: l.item.price, unit_cost: Number(row!.unit_cost), condition_status: 'saleable', line_total: l.value });
      cost += l.cost;
    }
    const costTotal = P(cost);
    const memo = `Return ${returnNo} for ${sale.invoiceNo}${sale.customerName ? ` · ${sale.customerName}` : ''}`;
    const party = sale.customerId ? { partyType: 'customer' as const, partyId: sale.customerId } : {};
    const je = await postJournal(tx, {
      date: input.date, memo, sourceType: 'sales_return', sourceId: id, userId: actor.id, lines: [
        { account: ACC.salesReturns, debit: total, description: memo },
        { account: ACC.cash, credit: refund, description: memo },
        { account: ACC.customerAR, credit: toAccount, description: memo, ...party },
        { account: ACC.inventory, debit: costTotal, description: memo },
        { account: ACC.cogs, credit: costTotal, description: memo },
      ],
    });
    await update(tx, 'sales_returns', { journal_entry_id: je }, 'id = ?', [id]);
    await audit(tx, actor.id, 'sale.returned', 'sales_returns', id, null, { returnNo, sale: sale.invoiceNo, total, refund });
    return id;
  });
}

/** Products that can be sold now: name, price and pieces on hand in the main store. */
export async function saleableProducts(db: Db): Promise<Array<{ id: number; name: string; price: number; stock: number }>> {
  const rows = await db.all<{ id: number; name: string; retail_price: string; q: string | null }>(
    `SELECT p.id, p.name, p.retail_price, (SELECT SUM(sb.quantity) FROM stock_balances sb JOIN warehouses w ON w.id = sb.warehouse_id WHERE sb.product_id = p.id AND w.code = 'MAIN') AS q
       FROM products p WHERE p.status = 'active' ORDER BY p.name`);
  return rows.map((r) => ({ id: r.id, name: r.name, price: Number(r.retail_price), stock: Number(r.q ?? 0) }));
}

/** Plain-text bill for WhatsApp. */
export function saleText(s: SaleView, company: string): string {
  const n = (v: number) => Math.round(v).toLocaleString('en-US');
  const lines = [`*${company}*`, `Bill ${s.invoiceNo} · ${s.date}`, s.customerName ? `Customer: ${s.customerName}` : '', ''];
  const merged = new Map<string, { qty: number; price: number }>();
  for (const i of s.items) { const k = `${i.name}|${i.price}`; const m = merged.get(k) ?? { qty: 0, price: i.price }; m.qty += i.qty; merged.set(k, m); }
  for (const [k, m] of merged) lines.push(`${k.split('|')[0]}: ${m.qty} × ${n(m.price)} = ${n(m.qty * m.price)}`);
  lines.push('', `Total: AFN ${n(s.subtotal)}`);
  if (s.discount) lines.push(`Discount: AFN ${n(s.discount)}`);
  lines.push(`To pay: AFN ${n(s.total)}`, `Paid: AFN ${n(s.paid)}`);
  if (s.unpaid > 0) lines.push(`Balance: AFN ${n(s.unpaid)}`);
  return lines.filter((l, i) => l !== '' || i > 2).join('\n');
}
