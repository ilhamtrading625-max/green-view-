import Link from 'next/link';
import { pageGuard, dbReady, locale } from '@/lib/server/context.ts';
import { listSales } from '@/lib/core/sales.ts';
import { salesHistory } from '@/lib/core/sales-history.ts';
import { amt, todayLocal } from '@/lib/core/util.ts';
import { t } from '@/lib/i18n.ts';

export const metadata = { title: 'Sales' };
const A = (v: number) => amt(v, false);

export default async function SalesPage({ searchParams }: { searchParams: Promise<{ q?: string; when?: string }> }) {
  const { user, perms } = await pageGuard('sales.view');
  const sp = await searchParams;
  const loc = await locale();
  const today = todayLocal();
  const when = sp.when === 'all' ? 'all' : sp.when === 'month' ? 'month' : 'today';
  const from = when === 'today' ? today : when === 'month' ? today.slice(0, 8) + '01' : undefined;
  const db = await dbReady();
  const rows = await listSales(db, user, { q: sp.q, from });
  const hist = await salesHistory(db);
  const sum = rows.reduce((s, r) => s + r.total, 0);
  const canCreate = user.user_type === 'owner' || perms.has('sales.create');
  const href = (w: string) => `/sales?${new URLSearchParams({ ...(sp.q ? { q: sp.q } : {}), when: w })}`;
  return (
    <div className="bx">
      <div className="bx-head"><h1>{t(loc, 'Sales')}</h1></div>
      <section className="bx-balance">
        <span>{t(loc, when === 'today' ? 'Sales today' : when === 'month' ? 'Sales this month' : 'All sales')}</span>
        <b className="money">AFN {A(sum)}</b>
        <small>{rows.length} {t(loc, 'bills')}</small>
      </section>
      <Link className="bx-row sx-hist" href="/sales/history">
        <div><b>{t(loc, 'Old system sales')}</b><span dir="ltr">{hist ? hist.period : t(loc, 'Upload the summary')}</span></div>
        <b className="money">{hist ? `AFN ${A(hist.total)}` : '→'}</b>
      </Link>
      {hist && <Link className="btn secondary" href="/sales/reorder" style={{ textAlign: 'center' }}>{t(loc, 'When to order from Biocos')} →</Link>}
      {canCreate && <Link className="btn" href="/sales/new" style={{ textAlign: 'center' }}>+ {t(loc, 'New sale')}</Link>}
      <div className="sx-tabs">
        {(['today', 'month', 'all'] as const).map((w) => <Link key={w} className={when === w ? "on" : ""} href={href(w)}>{t(loc, w === 'today' ? 'Today' : w === 'month' ? 'This month' : 'All')}</Link>)}
      </div>
      <form className="s-search" action="/sales">
        <input name="q" defaultValue={sp.q ?? ''} placeholder={t(loc, 'Bill number, customer or phone')} />
        <input type="hidden" name="when" value={when} />
        <button className="btn" type="submit">{t(loc, 'Search')}</button>
      </form>
      <section className="bx-month">
        {rows.length === 0 && <p className="muted">{t(loc, 'No sales yet.')}</p>}
        {rows.map((r) => (
          <Link className="bx-row" key={r.id} href={`/sales/${r.id}`}>
            <div><b>{r.customer || t(loc, 'Cash customer')}</b><span dir="ltr">{r.invoiceNo} · {r.date} · {r.items} {t(loc, 'items')}</span></div>
            <b className="money">{A(r.total)}</b>
          </Link>
        ))}
      </section>
    </div>
  );
}
