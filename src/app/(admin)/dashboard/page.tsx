import Link from 'next/link';
import { pageGuard, db, locale } from '@/lib/server/context.ts';
import { attention, businessSummary, dashboardFigures, salesTrend, stockByProduct, stockLevel } from '@/lib/core/dashboard.ts';
import { supplierFx } from '@/lib/core/fx.ts';
import { amt } from '@/lib/core/util.ts';
import { t } from '@/lib/i18n.ts';

export const metadata = { title: 'Dashboard' };

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const I = {
  box: <><path d="M21 8 12 3 3 8v8l9 5 9-5z" /><path d="m3 8 9 5 9-5M12 13v8" /></>,
  cash: <><rect x="2" y="6" width="20" height="12" rx="2" /><circle cx="12" cy="12" r="2.5" /></>,
  people: <><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" /></>,
  factory: <path d="M3 21h18M5 21V7l7-4 7 4v14M9 21v-6h6v6" />,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></>,
  receipt: <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><path d="M14 2v6h6M8 13h8M8 17h5" /></>,
};

function Ico({ d }: { d: React.ReactNode }) {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>;
}

export default async function Dashboard() {
  const { user, perms } = await pageGuard('dashboard.view');
  const loc = await locale();
  const d = db();
  const [f, week, alerts, stock] = await Promise.all([dashboardFigures(d), salesTrend(d, 7), attention(d), stockByProduct(d)]);
  const byQty = [...stock].sort((a, b) => b.qty - a.qty);
  const totalPcs = byQty.reduce((s, r) => s + r.qty, 0);
  const maxQty = Math.max(1, ...byQty.map((r) => r.qty));
  const lowCount = byQty.filter((r) => stockLevel(r.qty, r.minStock) === 'low').length;
  const stockShown = byQty;
  const LEVEL = { good: t(loc, 'Good'), ok: t(loc, 'OK'), low: t(loc, 'Low') };
  const bio = await d.one<{ id: number }>("SELECT id FROM suppliers WHERE code = 'BIOCOS'");
  const biocos = bio ? await supplierFx(d, bio.id) : null;
  const owner = user.user_type === 'owner';
  const seeMoney = owner || perms.has('accounts.view');
  const seeProfit = owner || perms.has('reports.profit');
  const sum = seeProfit ? await businessSummary(d, biocos && biocos.currency !== 'AFN' ? (biocos.owedBaseToday ?? biocos.owedBase) : null) : null;
  const maxDay = Math.max(0, ...week.map((x) => x.amount));
  const weekTotal = week.reduce((s, x) => s + x.amount, 0);

  // Dashboard figures as square boxes: round icon, label, amount (currency small), note.
  const tile = (icon: React.ReactNode, tone: '' | 'amber' | 'red', label: string, value: string, note?: string, href?: string) => {
    const m = /^(-?)([A-Z]{3}) (.*)$/.exec(value);
    const body = (
      <>
        <span className={`sb-ic ${tone}`}><Ico d={icon} /></span>
        <span className="sb-l">{label}</span>
        <b className="sb-v money">{m ? <><i>{m[2]}</i>{m[1]}{m[3]}</> : value}</b>
        {note && <em className="sb-n">{note}</em>}
      </>
    );
    return href ? <Link href={href} className="sb" key={label}>{body}</Link> : <div className="sb" key={label}>{body}</div>;
  };

  const items: Array<[string, string, string]> = [];
  if (alerts.lowStock > 0) items.push(['#d97706', `${alerts.lowStock} ${t(loc, 'products low on stock')}`, t(loc, 'Reorder')]);
  if (alerts.expiring > 0) items.push(['#a8261b', `${alerts.expiring} ${t(loc, 'batches expire within')} ${alerts.expiryDays} ${t(loc, 'days')}`, t(loc, 'View')]);
  if (alerts.pendingOrders > 0) items.push(['#2563eb', `${alerts.pendingOrders} ${t(loc, 'distributor orders waiting')}`, t(loc, 'Open')]);

  return (
    <>
      <section className="welcome" aria-hidden="true" />

      <section className="hero" aria-label={t(loc, 'Sales this month')}>
        <div className="row">
          <span className="label">{t(loc, 'Sales this month')}</span>
          <span className="chip">{t(loc, '7 days')}: {amt(weekTotal).replace(/\.00$/, '')}</span>
        </div>
        <span className="big money">{amt(f.salesMonth)}</span>
        <div className="bars" role="img" aria-label={t(loc, 'Sales in the last 7 days')}>
          {week.map((x, i) => (
            <i key={x.date} className={i === week.length - 1 ? 'today' : ''} style={{ height: maxDay > 0 ? `${Math.max(6, Math.round((Math.max(0, x.amount) / maxDay) * 100))}%` : '6%' }} />
          ))}
        </div>
        <div className="days">
          {week.map((x, i) => {
            const label = t(loc, DAYS[new Date(x.date + 'T00:00:00Z').getUTCDay()]);
            return i === week.length - 1 ? <b key={x.date}>{label}</b> : <span key={x.date}>{label}</span>;
          })}
        </div>
      </section>

      <div className="sbox">
        {seeMoney && tile(I.box, '', t(loc, 'Stock value'), amt(f.stockValue), undefined, '/dashboard/stock')}
        {seeMoney && tile(I.cash, '', t(loc, 'Cash and bank'), amt(f.cashBank), undefined, '/dashboard/cash')}
        {seeMoney && tile(I.people, 'amber', t(loc, 'Distributor accounts'), amt(Math.abs(f.distributorNet)),
          f.distributorNet < 0 ? t(loc, 'advance held') : f.distributorNet > 0 ? t(loc, 'owed to us') : undefined, '/dashboard/distributors')}
        {seeMoney && biocos && biocos.currency !== 'AFN'
          ? tile(I.factory, 'red', t(loc, 'Payable to Biocos'), amt(biocos.owedBaseToday ?? biocos.owedBase),
              `PKR ${amt(biocos.owedFc, false)}${biocos.owedBaseToday !== null ? ` · ${t(loc, "at today's rate")}` : ''}`, '/biocos')
          : seeMoney && tile(I.factory, 'red', t(loc, 'Payable to Biocos'), amt(f.supplierPayable), undefined, '/biocos')}
        {seeMoney && tile(I.user, '', t(loc, 'Customers owe'), amt(f.customerReceivable), undefined, '/customers')}
        {seeProfit && tile(I.receipt, 'amber', t(loc, 'Gross profit'), amt(f.grossProfitMonth), t(loc, 'this month'), '/dashboard/profit')}
        {seeMoney && tile(I.receipt, 'red', t(loc, 'Expenses this month'), amt(f.expensesMonth), undefined, '/expenses')}
      </div>


      {sum && (
        <>
          <div className="section-head"><h2>{t(loc, 'Business summary')}</h2></div>
          <section className="bs-card">
            <table className="bs-t">
              <thead><tr><th /><th>{t(loc, 'This month')}</th><th>{t(loc, 'Last month')}<small>{t(loc, 'same days')}</small></th><th>{t(loc, 'Change')}</th></tr></thead>
              <tbody>
                {([['Sales', 'sales', 1], ['Gross profit', 'gross', 1], ['Expenses', 'expenses', -1], ['Net profit', 'net', 1], ['Collected from customers', 'collected', 1]] as const).map(([label, k, good]) => {
                  const a = sum.thisMonth[k]; const b = sum.lastToDate[k];
                  const pct = b ? Math.round(((a - b) / Math.abs(b)) * 100) : null;
                  const up = a > b; const same = a === b;
                  const tone = same ? '' : (up ? good > 0 : good < 0) ? 'good' : 'bad';
                  return (
                    <tr key={k} className={k === 'net' ? 'bs-net' : ''}>
                      <th>{t(loc, label)}</th>
                      <td className="money">{amt(a, false)}</td>
                      <td className="money">{amt(b, false)}</td>
                      <td className={`bs-ch ${tone}`}>{same ? '—' : `${up ? '▲' : '▼'} ${pct === null ? t(loc, 'new') : `${Math.abs(pct)}%`}`}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="bs-note">{t(loc, 'Last month full')}: {t(loc, 'Sales')} {amt(sum.lastMonth.sales, false)} · {t(loc, 'Net profit')} {amt(sum.lastMonth.net, false)}</p>
          </section>

          <section className="bs-card">
            <h3 className="bs-h">{t(loc, 'Where the business stands today')}</h3>
            <div className="bs-pos">
              <div className="bs-col">
                <b className="bs-lab good">{t(loc, 'What we have')}</b>
                <div><span>{t(loc, 'Cash and bank')}</span><b className="money">{amt(sum.position.cash, false)}</b></div>
                <div><span>{t(loc, 'Stock value')}</span><b className="money">{amt(sum.position.stock, false)}</b></div>
                <div><span>{t(loc, 'Customers owe')}</span><b className="money">{amt(sum.position.customers, false)}</b></div>
                {sum.position.distributors > 0 && <div><span>{t(loc, 'Distributors owe')}</span><b className="money">{amt(sum.position.distributors, false)}</b></div>}
                <div className="bs-tot"><span>{t(loc, 'Total')}</span><b className="money">{amt(sum.position.have, false)}</b></div>
              </div>
              <div className="bs-col">
                <b className="bs-lab bad">{t(loc, 'What we owe')}</b>
                <div><span>{t(loc, 'Payable to Biocos')}</span><b className="money">{amt(sum.position.supplier, false)}</b></div>
                {sum.position.distributors < 0 && <div><span>{t(loc, 'Distributor advances')}</span><b className="money">{amt(-sum.position.distributors, false)}</b></div>}
                <div className="bs-tot"><span>{t(loc, 'Total')}</span><b className="money">{amt(sum.position.owe, false)}</b></div>
              </div>
            </div>
            <div className={`bs-worth ${sum.position.worth >= 0 ? 'good' : 'bad'}`}><span>{t(loc, 'Business worth (have − owe)')}</span><b className="money">AFN {amt(sum.position.worth, false)}</b></div>
          </section>

          <section className="bs-card">
            <h3 className="bs-h">{t(loc, 'Last 6 months')}</h3>
            <table className="bs-t bs-m">
              <thead><tr><th>{t(loc, 'Month')}</th><th>{t(loc, 'Sales')}</th><th>{t(loc, 'Expenses')}</th><th>{t(loc, 'Net profit')}</th></tr></thead>
              <tbody>
                {sum.months.map((m) => (
                  <tr key={m.month}><th dir="ltr">{m.month}</th><td className="money">{amt(m.sales, false)}</td><td className="money">{amt(m.expenses, false)}</td><td className={`money ${m.net < 0 ? 'bs-neg' : ''}`}>{amt(m.net, false)}</td></tr>
                ))}
              </tbody>
            </table>
            <p className="bs-note">{t(loc, 'Profit counts the cost of goods only for bills made in this system; cash sales from the old cash book have no cost, so their profit looks higher.')}</p>
          </section>
        </>
      )}

      <div className="section-head"><h2>{t(loc, 'Needs attention')}</h2></div>
      <div className="list">
        {items.length === 0 && <div className="item"><span className="dot" style={{ background: '#0E3B2C' }} /><span>{t(loc, 'All clear: no low stock, expiring batches or waiting orders.')}</span></div>}
        {items.map(([color, text, action]) => (
          <div className="item" key={text}><span className="dot" style={{ background: color }} /><span>{text}</span><span className="muted">{action}</span></div>
        ))}
      </div>

      {byQty.length > 0 && (
        <>
          <div className="section-head"><h2>{t(loc, 'Stock in hand')}</h2></div>
          <section className="sq-card">
            <div className="sq-tot">
              <div><small>{t(loc, 'Total stock')}</small><b className="money">{totalPcs.toLocaleString('en-US')} {t(loc, 'pcs')}</b></div>
              {lowCount > 0 && <span className="sq-tag low">{lowCount} {t(loc, 'low')}</span>}
            </div>
            {stockShown.map((r) => {
              const lv = stockLevel(r.qty, r.minStock);
              return (
                <Link key={r.id} href={`/products/${r.id}`} className="sq-row">
                  {r.imageId ? <img src={`/media/product/${r.imageId}`} alt="" loading="lazy" /> : <span className="sq-ph" aria-hidden="true">{r.name.slice(0, 1)}</span>}
                  <span className="sq-n">{r.name}</span>
                  <span className="sq-q"><small>{t(loc, 'pcs')}</small><b className="money">{r.qty.toLocaleString('en-US')}</b><span className={`sq-tag ${lv}`}>{LEVEL[lv]}</span></span>
                  <span className="sq-bar"><i className={lv === 'low' ? 'low' : ''} style={{ width: `${Math.max(2, (r.qty / maxQty) * 100)}%` }} /></span>
                </Link>
              );
            })}
          </section>
        </>
      )}
    </>
  );
}
