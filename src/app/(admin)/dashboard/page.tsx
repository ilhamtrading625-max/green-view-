import Link from 'next/link';
import { pageGuard, db, locale } from '@/lib/server/context.ts';
import { attention, dashboardFigures, salesTrend, stockByProduct, stockLevel } from '@/lib/core/dashboard.ts';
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
  const stockShown = byQty.length > 10 ? [...byQty.slice(0, 7), ...byQty.slice(-3)] : byQty;
  const LEVEL = { good: t(loc, 'Good'), ok: t(loc, 'OK'), low: t(loc, 'Low') };
  const bio = await d.one<{ id: number }>("SELECT id FROM suppliers WHERE code = 'BIOCOS'");
  const biocos = bio ? await supplierFx(d, bio.id) : null;
  const owner = user.user_type === 'owner';
  const seeMoney = owner || perms.has('accounts.view');
  const seeProfit = owner || perms.has('reports.profit');
  const maxDay = Math.max(0, ...week.map((x) => x.amount));
  const weekTotal = week.reduce((s, x) => s + x.amount, 0);

  // Dashboard figures as one list: icon, label (and note), amount, arrow. Amounts never wrap.
  const tile = (icon: React.ReactNode, tone: '' | 'amber' | 'red', label: string, value: string, note?: string, href?: string) => {
    const body = (
      <>
        <span className={`dl-ic ${tone}`}><Ico d={icon} /></span>
        <span className="dl-m"><small>{label}</small>{note && <em>{note}</em>}</span>
        <b className="dl-v money">{value}</b>
        {href && <span className="dl-go" aria-hidden="true">›</span>}
      </>
    );
    return href ? <Link href={href} className="dl-row" key={label}>{body}</Link> : <div className="dl-row" key={label}>{body}</div>;
  };

  const items: Array<[string, string, string]> = [];
  if (alerts.lowStock > 0) items.push(['#d97706', `${alerts.lowStock} ${t(loc, 'products low on stock')}`, t(loc, 'Reorder')]);
  if (alerts.expiring > 0) items.push(['#a8261b', `${alerts.expiring} ${t(loc, 'batches expire within')} ${alerts.expiryDays} ${t(loc, 'days')}`, t(loc, 'View')]);
  if (alerts.pendingOrders > 0) items.push(['#2563eb', `${alerts.pendingOrders} ${t(loc, 'distributor orders waiting')}`, t(loc, 'Open')]);

  return (
    <>
      <section className="welcome">
        <span>{t(loc, 'Assalam-o-Alaikum')}</span>
      </section>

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

      <div className="dl">
        {seeMoney && tile(I.box, '', t(loc, 'Stock value'), amt(f.stockValue), undefined, '/dashboard/stock')}
        {seeMoney && tile(I.cash, '', t(loc, 'Cash and bank'), amt(f.cashBank), undefined, '/dashboard/cash')}
        {seeMoney && tile(I.people, 'amber', t(loc, 'Distributor accounts'), amt(Math.abs(f.distributorNet)),
          f.distributorNet < 0 ? t(loc, 'advance held') : f.distributorNet > 0 ? t(loc, 'owed to us') : undefined, '/dashboard/distributors')}
        {seeMoney && biocos && biocos.currency !== 'AFN'
          ? tile(I.factory, 'red', t(loc, 'Payable to Biocos'), `PKR ${amt(biocos.owedFc, false).replace(/\.00$/, '')}`,
              biocos.owedBaseToday !== null ? `≈ ${amt(biocos.owedBaseToday).replace(/\.00$/, '')} ${t(loc, "at today's rate")}` : t(loc, 'Enter a PKR rate to see AFN'), '/biocos')
          : seeMoney && tile(I.factory, 'red', t(loc, 'Payable to Biocos'), amt(f.supplierPayable), undefined, '/biocos')}
        {seeMoney && tile(I.user, '', t(loc, 'Customers owe'), amt(f.customerReceivable), undefined, '/customers')}
        {seeProfit && tile(I.receipt, 'amber', t(loc, 'Gross profit'), amt(f.grossProfitMonth), t(loc, 'this month'), '/dashboard/profit')}
        {seeMoney && tile(I.receipt, 'red', t(loc, 'Expenses this month'), amt(f.expensesMonth), undefined, '/dashboard/expenses')}
      </div>

      <div className="section-head"><h2>{t(loc, 'Needs attention')}</h2></div>
      <div className="list">
        {items.length === 0 && <div className="item"><span className="dot" style={{ background: '#161616' }} /><span>{t(loc, 'All clear: no low stock, expiring batches or waiting orders.')}</span></div>}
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
                  <span className="sq-q money">{r.qty.toLocaleString('en-US')} <span className={`sq-tag ${lv}`}>{LEVEL[lv]}</span></span>
                  <span className="sq-bar"><i className={lv === 'low' ? 'low' : ''} style={{ width: `${Math.max(2, (r.qty / maxQty) * 100)}%` }} /></span>
                </Link>
              );
            })}
            <Link href="/dashboard/stock" className="sq-more">{t(loc, 'See all')} {byQty.length} {t(loc, 'Products')} ›</Link>
          </section>
        </>
      )}
    </>
  );
}
