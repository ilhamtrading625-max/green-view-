import { pageGuard, db, locale } from '@/lib/server/context.ts';
import { dashboardFigures, salesTrend, topProducts } from '@/lib/core/dashboard.ts';
import { lakh, pkr, todayPk } from '@/lib/core/util.ts';
import { t } from '@/lib/i18n.ts';

export const metadata = { title: 'Dashboard' };

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function trendPoints(values: number[], w = 320, h = 80): string {
  const max = Math.max(...values, 0);
  const min = Math.min(...values, 0);
  const span = max - min || 1;
  return values.map((v, i) => `${((i / Math.max(1, values.length - 1)) * w).toFixed(1)},${(h - 6 - ((v - min) / span) * (h - 12)).toFixed(1)}`).join(' ');
}

export default async function Dashboard() {
  const { user, perms } = await pageGuard('dashboard.view');
  const loc = await locale();
  const d = db();
  const [f, trend, top] = await Promise.all([dashboardFigures(d), salesTrend(d, 30), topProducts(d, 3)]);
  const owner = user.user_type === 'owner';
  const seeMoney = owner || perms.has('accounts.view');
  const seeProfit = owner || perms.has('reports.profit');
  const month = t(loc, MONTHS[Number(todayPk().slice(5, 7)) - 1]);
  const hasSales = trend.some((p) => p.amount !== 0);
  const maxQty = Math.max(1, ...top.map((p) => p.qty));
  const heroLabel = seeProfit ? `${t(loc, 'Gross profit')} · ${month}` : `${t(loc, 'Sales')} · ${month}`;
  const heroValue = seeProfit ? f.grossProfitMonth : f.salesMonth;

  return (
    <>
      <p className="muted" style={{ margin: '0 0 14px' }}>{t(loc, 'Assalam-o-Alaikum')}, <b style={{ color: 'var(--ink)' }}>{user.name}</b></p>
      <div className="dash-grid">
        <div className="stack">
          <section className="card hero" aria-label={heroLabel}>
            <span className="label">{heroLabel}</span>
            <span className="big money">{pkr(heroValue)}</span>
            <svg viewBox="0 0 320 80" width="100%" height="80" role="img" aria-label={t(loc, 'Sales in the last 30 days')}>
              <polyline points={trendPoints(trend.map((p) => p.amount))} fill="none" stroke={hasSales ? '#f2d64b' : '#2a5039'} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
              <line x1="0" y1="79" x2="320" y2="79" stroke="#1d3f2b" strokeWidth="1" />
            </svg>
            <span className="muted" style={{ fontSize: 12, marginTop: -8 }}>{hasSales ? t(loc, 'Sales in the last 30 days') : t(loc, 'No sales recorded in the last 30 days yet')}</span>
            <div className="pair">
              <div className="mini"><span>{t(loc, 'Sales')}</span><b className="money">{pkr(f.salesMonth)}</b></div>
              {seeMoney && <div className="mini"><span>{t(loc, 'Expenses')}</span><b className="money">{pkr(f.expensesMonth)}</b></div>}
            </div>
          </section>

          <div className="actions">
            <span className="btn" aria-disabled="true" title={t(loc, 'Coming soon')} style={{ opacity: 0.55 }}>+ {t(loc, 'New sale')}</span>
            <span className="btn secondary" aria-disabled="true" title={t(loc, 'Coming soon')} style={{ opacity: 0.55 }}>{t(loc, 'Receive stock')}</span>
          </div>
        </div>

        <div className="stack">
          {seeMoney && (
            <div className="pills">
              <div className="pill"><span>{t(loc, 'Stock value')}</span><b className="money">{lakh(f.stockValue)}</b></div>
              <div className="pill"><span>{t(loc, 'Cash and bank')}</span><b className="money">{lakh(f.cashBank)}</b></div>
              <div className="pill"><span>{t(loc, 'Biocos due')}</span><b className={`money ${f.supplierPayable > 0 ? 'neg' : ''}`}>{lakh(f.supplierPayable)}</b></div>
              <div className="pill"><span>{t(loc, 'Customers owe')}</span><b className="money">{lakh(f.customerReceivable)}</b></div>
              <div className="pill">
                <span>{t(loc, 'Distributors')}</span>
                <b className="money">{lakh(Math.abs(f.distributorNet))}</b>
                <span className="note">{f.distributorNet < 0 ? t(loc, 'advance held') : f.distributorNet > 0 ? t(loc, 'owed to us') : '—'}</span>
              </div>
            </div>
          )}

          <section className="card stack" style={{ gap: 14 }}>
            <h2 style={{ margin: 0, fontSize: 15 }}>{t(loc, 'Top products this month')}</h2>
            {top.length === 0 && <p className="empty">{t(loc, 'Best sellers will appear here once sales are entered.')}</p>}
            {top.map((p) => (
              <div className="bar-row" key={p.name}>
                <div className="lbl"><span>{p.name}</span><span className="muted money">{p.qty} pcs</span></div>
                <div className="bar"><i style={{ width: `${Math.round((p.qty / maxQty) * 100)}%` }} /></div>
              </div>
            ))}
          </section>
        </div>
      </div>
    </>
  );
}
