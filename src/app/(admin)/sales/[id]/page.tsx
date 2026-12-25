import Link from 'next/link';
import { notFound } from 'next/navigation';
import { pageGuard, dbReady, locale } from '@/lib/server/context.ts';
import { getSale, saleText } from '@/lib/core/sales.ts';
import { getSettings, whatsappNumber } from '@/lib/core/settings.ts';
import { amt, amtRate } from '@/lib/core/util.ts';
import { t } from '@/lib/i18n.ts';
import { PrintButton } from './print-button.tsx';

export const metadata = { title: 'Bill' };
const A = (v: number) => amt(v, false);

export default async function SaleBill({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; returned?: string }> }) {
  const { user, perms } = await pageGuard('sales.view');
  const sp = await searchParams;
  const loc = await locale();
  const db = await dbReady();
  const s = await getSale(db, user, Number((await params).id));
  if (!s) notFound();
  const c = await getSettings(db);
  const company = c.company_name || 'Green View Trading Ltd';
  const wa = s.customerPhone ? whatsappNumber(s.customerPhone) : null;
  const waLink = `https://wa.me/${wa ?? ''}?text=${encodeURIComponent(saleText(s, company))}`;
  const canReturn = (user.user_type === 'owner' || perms.has('sales.create')) && s.items.some((i) => i.qty > i.returned);
  const merged = new Map<string, { name: string; qty: number; price: number; total: number }>();
  for (const i of s.items) { const k = `${i.productId}|${i.price}`; const m = merged.get(k) ?? { name: i.name, qty: 0, price: i.price, total: 0 }; m.qty += i.qty; m.total += i.lineTotal; merged.set(k, m); }
  return (
    <div className="bx">
      <div className="bx-head no-print"><h1>{t(loc, 'Bill')} {s.invoiceNo}</h1><Link className="bx-rates" href="/sales">← {t(loc, 'Sales')}</Link></div>
      {sp.ok && <div className="alert ok no-print">{t(loc, 'Sale saved.')}</div>}
      {sp.returned && <div className="alert ok no-print">{t(loc, 'Return saved.')}</div>}
      <div className="bill card">
        <div className="bill-head">
          <img src="/logo-v5.png" alt="" width={54} height={54} />
          <div><b>{company}</b><small>{c.company_address}</small><small dir="ltr">{c.company_phone}{c.company_whatsapp ? ` · WhatsApp ${c.company_whatsapp}` : ''}</small></div>
        </div>
        <div className="bill-meta">
          <span>{t(loc, 'Bill')}: <b dir="ltr">{s.invoiceNo}</b></span><span>{t(loc, 'Date')}: <b dir="ltr">{s.date}</b></span>
          <span>{t(loc, 'Customer')}: <b>{s.customerName || t(loc, 'Cash customer')}</b></span>
        </div>
        <table className="bill-t">
          <thead><tr><th>{t(loc, 'Product')}</th><th>{t(loc, 'Qty')}</th><th>{t(loc, 'Price')}</th><th>{t(loc, 'Amount')}</th></tr></thead>
          <tbody>{[...merged.values()].map((m, i) => <tr key={i}><td>{m.name}</td><td className="money">{m.qty}</td><td className="money">{amtRate(m.price, false)}</td><td className="money">{A(m.total)}</td></tr>)}</tbody>
        </table>
        <div className="bill-sum">
          <div><span>{t(loc, 'Total')}</span><b className="money">{A(s.subtotal)}</b></div>
          {s.discount > 0 && <div><span>{t(loc, 'Discount')}</span><b className="money">−{A(s.discount)}</b></div>}
          <div className="big"><span>{t(loc, 'To pay')}</span><b className="money">AFN {A(s.total)}</b></div>
          <div><span>{t(loc, 'Paid')}</span><b className="money">{A(s.paid)}</b></div>
          {s.unpaid > 0 && <div><span>{t(loc, 'On customer account')}</span><b className="money">{A(s.unpaid)}</b></div>}
          {s.returnedTotal > 0 && <div><span>{t(loc, 'Returned')}</span><b className="money">−{A(s.returnedTotal)}</b></div>}
        </div>
        <p className="bill-foot">{t(loc, 'Thank you for your business.')}</p>
      </div>
      <div className="bx-actions no-print">
        <PrintButton label={t(loc, 'Print / PDF')} />
        <a className="btn wa-btn" href={waLink} target="_blank" rel="noopener">{t(loc, 'Send on WhatsApp')}</a>
      </div>
      {canReturn && <Link className="btn secondary no-print" href={`/sales/${s.id}/return`} style={{ textAlign: 'center' }}>{t(loc, 'Goods return')}</Link>}
      {s.returns.length > 0 && (
        <section className="bx-month no-print">
          {s.returns.map((r) => <div className="bx-row" key={r.id}><div><b dir="ltr">{r.returnNo}</b><span dir="ltr">{r.date}{r.refund ? ` · ${t(loc, 'Cash back')} ${A(r.refund)}` : ''}</span></div><b className="money minus">−{A(r.total)}</b></div>)}
        </section>
      )}
    </div>
  );
}
