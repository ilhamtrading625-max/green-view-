'use client';
import { useMemo, useState } from 'react';

type Product = { id: number; name: string; price: number; stock: number };
type Customer = { id: number; name: string; phone: string | null; balance: number };
type Row = { productId: number; qty: string; price: string };

const n = (v: number) => Math.round(v).toLocaleString('en-US');

export function SaleForm({ products, customers, today, canDiscount, action, L }: {
  products: Product[]; customers: Customer[]; today: string; canDiscount: boolean;
  action: (form: FormData) => Promise<void>; L: Record<string, string>;
}) {
  const [rows, setRows] = useState<Row[]>([]);
  const [pick, setPick] = useState('');
  const [customer, setCustomer] = useState('');
  const [discount, setDiscount] = useState('');
  const [payment, setPayment] = useState<'cash' | 'credit' | 'part'>('cash');
  const [paidPart, setPaidPart] = useState('');
  const byId = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const byName = useMemo(() => new Map(products.map((p) => [p.name.toLowerCase(), p])), [products]);
  const cust = useMemo(() => customers.find((c) => `${c.name}${c.phone ? ` · ${c.phone}` : ''}` === customer || c.name === customer) ?? null, [customer, customers]);

  const subtotal = rows.reduce((s, r) => s + (Number(r.qty) || 0) * (Number(r.price) || 0), 0);
  const disc = Math.min(subtotal, Number(discount) || 0);
  const total = Math.max(0, subtotal - disc);
  const paid = payment === 'cash' ? total : payment === 'credit' ? 0 : Math.min(total, Number(paidPart) || 0);
  const unpaid = total - paid;
  const over = rows.some((r) => (Number(r.qty) || 0) > (byId.get(r.productId)?.stock ?? 0));
  const needCustomer = unpaid > 0 && !cust;

  function add(name: string) {
    const p = byName.get(name.trim().toLowerCase());
    if (!p) { setPick(name); return; }
    setRows((rs) => rs.some((r) => r.productId === p.id) ? rs.map((r) => r.productId === p.id ? { ...r, qty: String((Number(r.qty) || 0) + 1) } : r) : [...rs, { productId: p.id, qty: '1', price: String(p.price) }]);
    setPick('');
  }
  const set = (i: number, k: 'qty' | 'price', v: string) => setRows((rs) => rs.map((r, j) => j === i ? { ...r, [k]: v } : r));

  const payload = JSON.stringify({ items: rows.map((r) => ({ productId: r.productId, qty: Number(r.qty) || 0, price: Number(r.price) || 0 })), discount: disc, paid, customerId: cust?.id ?? null });

  return (
    <form action={action} className="sale-form">
      <input type="hidden" name="payload" value={payload} />
      <section className="card sf-sec">
        <label className="sl">{L.addProduct}
          <input list="sale-products" value={pick} placeholder={L.typeName} onChange={(e) => (byName.has(e.target.value.trim().toLowerCase()) ? add(e.target.value) : setPick(e.target.value))} />
        </label>
        <datalist id="sale-products">{products.map((p) => <option key={p.id} value={p.name}>{`${L.stock} ${n(p.stock)} · AFN ${n(p.price)}`}</option>)}</datalist>
        {rows.length === 0 && <p className="muted" style={{ margin: 0 }}>{L.noItems}</p>}
        {rows.map((r, i) => {
          const p = byId.get(r.productId)!;
          const short = (Number(r.qty) || 0) > p.stock;
          return (
            <div className="sl-row" key={r.productId}>
              <div className="sl-name"><b>{p.name}</b><small className={short ? 'bad' : ''}>{L.stock}: {n(p.stock)}</small></div>
              <label>{L.qty}<input inputMode="numeric" value={r.qty} onChange={(e) => set(i, 'qty', e.target.value)} /></label>
              <label>{L.price}<input inputMode="decimal" value={r.price} onChange={(e) => set(i, 'price', e.target.value)} /></label>
              <span className="sl-sum money">{n((Number(r.qty) || 0) * (Number(r.price) || 0))}</span>
              <button type="button" className="sl-x" aria-label={L.remove} onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))}>×</button>
            </div>
          );
        })}
      </section>

      <section className="card sf-sec">
        <label className="sl">{L.customer}
          <input list="sale-customers" value={customer} placeholder={L.customerHint} onChange={(e) => setCustomer(e.target.value)} />
        </label>
        <datalist id="sale-customers">{customers.map((c) => <option key={c.id} value={`${c.name}${c.phone ? ` · ${c.phone}` : ''}`} />)}</datalist>
        {cust && <small className="muted">{L.balance}: AFN {n(cust.balance)}</small>}
        {!cust && customer.trim() !== '' && <input type="hidden" name="customerName" value={customer} />}
        <input type="hidden" name="date" value={today} />
        <div className="pay-pick">
          {(['cash', 'credit', 'part'] as const).map((k) => (
            <button type="button" key={k} className={payment === k ? 'on' : ''} onClick={() => setPayment(k)}>{L[k]}</button>
          ))}
        </div>
        {payment === 'part' && <label className="sl">{L.paidNow}<input inputMode="decimal" value={paidPart} onChange={(e) => setPaidPart(e.target.value)} /></label>}
        {canDiscount && <label className="sl">{L.discount}<input inputMode="decimal" value={discount} onChange={(e) => setDiscount(e.target.value)} placeholder="0" /></label>}
      </section>

      <section className="sale-total">
        <div><span>{L.subtotal}</span><b className="money">{n(subtotal)}</b></div>
        {disc > 0 && <div><span>{L.discount}</span><b className="money">−{n(disc)}</b></div>}
        <div className="big"><span>{L.total}</span><b className="money">AFN {n(total)}</b></div>
        <div><span>{L.paid}</span><b className="money">{n(paid)}</b></div>
        {unpaid > 0 && <div><span>{L.onAccount}</span><b className="money">{n(unpaid)}</b></div>}
      </section>
      {over && <div className="alert error">{L.notEnough}</div>}
      {needCustomer && <div className="alert error">{L.needCustomer}</div>}
      <button className="btn" type="submit" disabled={!rows.length || over || needCustomer || total <= 0}>{L.save}</button>
    </form>
  );
}
