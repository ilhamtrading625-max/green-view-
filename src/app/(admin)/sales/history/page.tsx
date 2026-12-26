import Link from 'next/link';
import { pageGuard, dbReady, locale } from '@/lib/server/context.ts';
import { salesHistory, salesHistoryPeriods } from '@/lib/core/sales-history.ts';
import { amt } from '@/lib/core/util.ts';
import { t } from '@/lib/i18n.ts';
import { uploadSalesHistory } from '../actions.ts';

export const metadata = { title: 'Old system sales' };
const A = (v: number) => amt(v, false);

export default async function SalesHistoryPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; p?: string }> }) {
  const { user, perms } = await pageGuard('sales.view');
  const sp = await searchParams;
  const loc = await locale();
  const db = await dbReady();
  const periods = await salesHistoryPeriods(db);
  const h = await salesHistory(db, Number(sp.p) || undefined);
  const canUpload = user.user_type === 'owner' || perms.has('imports.upload');
  const max = Math.max(1, ...(h?.rows ?? []).map((r) => r.sales));
  return (
    <div className="bx">
      <div className="bx-head"><h1>{t(loc, 'Old system sales')}</h1><Link className="bx-rates" href="/sales">← {t(loc, 'Sales')}</Link></div>
      {sp.error && <div className="alert error">{sp.error}</div>}
      {sp.ok && <div className="alert ok">{t(loc, 'Saved.')}</div>}
      {periods.length > 1 && (
        <div className="sx-tabs">
          {periods.map((p) => <Link key={p.id} className={h?.id === p.id ? 'on' : ''} href={`/sales/history?p=${p.id}`}>{p.months ? (p.months >= 12 && p.months % 12 === 0 ? `${p.months / 12} ${t(loc, p.months === 12 ? 'year' : 'years')}` : `${p.months} ${t(loc, 'months')}`) : p.period}</Link>)}
        </div>
      )}
      {h ? (
        <>
          <section className="bx-balance">
            <span>{t(loc, 'Total sales')} · <span dir="ltr">{h.period}</span></span>
            <b className="money">AFN {A(h.total)}</b>
            <small>{h.units.toLocaleString('en-US')} {t(loc, 'pcs')} · {h.rows.length} {t(loc, 'products')} · {t(loc, 'average')} {A(h.units ? h.total / h.units : 0)}</small>
          </section>
          {h.months && <p className="muted" style={{ margin: 0 }}>{t(loc, 'Average per month')}: <b className="money">AFN {A(h.total / h.months)}</b> · {Math.round(h.units / h.months).toLocaleString('en-US')} {t(loc, 'pcs')}</p>}
          <Link className="btn secondary" href="/sales/reorder" style={{ textAlign: 'center' }}>{t(loc, 'When to order from Biocos')} →</Link>
          <p className="muted" style={{ margin: 0 }}>{t(loc, 'For reports only. These sales are already inside the opening balances, so they do not change the accounts.')}</p>
          <section className="sq-card ex-groups">
            {h.rows.map((r, i) => (
              <div key={r.name} className="ex-g">
                <span className="ex-n">{i + 1}. {r.name}</span>
                <b className="money">{A(r.sales)}</b>
                <span className="sq-bar"><i style={{ width: `${Math.max(2, (r.sales / max) * 100)}%` }} /></span>
                <small className="muted" style={{ gridColumn: '1 / -1' }}>{r.units.toLocaleString('en-US')} {t(loc, 'pcs')} · {t(loc, 'average')} {A(r.units ? r.sales / r.units : 0)} · {((r.sales / (h.total || 1)) * 100).toFixed(1)}%</small>
              </div>
            ))}
          </section>
        </>
      ) : <p className="muted">{t(loc, 'Nothing uploaded yet.')}</p>}
      {canUpload && (
        <form action={uploadSalesHistory} className="form card" encType="multipart/form-data">
          <p className="muted" style={{ margin: 0 }}>{t(loc, 'Upload the product-wise sales summary from the old system (.csv). A new upload for the same period replaces the old one.')}</p>
          <label>{t(loc, 'File (.csv)')}<input name="file" type="file" accept=".csv,text/csv" required /></label>
          <button className="btn" type="submit">{t(loc, 'Upload')}</button>
        </form>
      )}
    </div>
  );
}
