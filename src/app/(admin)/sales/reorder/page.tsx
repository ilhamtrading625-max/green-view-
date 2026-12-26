import Link from 'next/link';
import { pageGuard, dbReady, locale } from '@/lib/server/context.ts';
import { reorderPlan } from '@/lib/core/sales-history.ts';
import { t } from '@/lib/i18n.ts';

export const metadata = { title: 'When to order' };
const N = (v: number) => Math.round(v).toLocaleString('en-US');

export default async function ReorderPage({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  await pageGuard('sales.view');
  const sp = await searchParams;
  const loc = await locale();
  const cover = [1, 2, 3, 6].includes(Number(sp.m)) ? Number(sp.m) : 3;
  const plan = await reorderPlan(await dbReady(), cover);
  const soon = plan?.rows.filter((r) => r.monthsLeft !== null && r.monthsLeft < cover) ?? [];
  const totalOrder = plan?.rows.reduce((s, r) => s + r.order, 0) ?? 0;
  return (
    <div className="bx">
      <div className="bx-head"><h1>{t(loc, 'When to order from Biocos')}</h1><Link className="bx-rates" href="/sales/history">← {t(loc, 'Old system sales')}</Link></div>
      {!plan ? <p className="muted">{t(loc, 'Upload a sales summary linked to products first.')}</p> : (
        <>
          <section className="bx-balance">
            <span>{t(loc, 'Order to cover')} {cover} {t(loc, cover === 1 ? 'month' : 'months')}</span>
            <b className="money">{N(totalOrder)} {t(loc, 'pcs')}</b>
            <small>{soon.length} {t(loc, 'products run out before then')} · {t(loc, 'based on')} <span dir="ltr">{plan.basis.period}</span></small>
          </section>
          <div className="sx-tabs">
            {[1, 2, 3, 6].map((m) => <Link key={m} className={cover === m ? 'on' : ''} href={`/sales/reorder?m=${m}`}>{m} {t(loc, m === 1 ? 'month' : 'months')}</Link>)}
          </div>
          <section className="bs-card">
            <table className="bs-t ro-t">
              <thead><tr><th>{t(loc, 'Product')}</th><th>{t(loc, 'In stock')}</th><th>{t(loc, 'Sells / month')}</th><th>{t(loc, 'Lasts')}</th><th>{t(loc, 'Order')}</th></tr></thead>
              <tbody>
                {plan.rows.map((r) => {
                  const tone = r.monthsLeft === null ? '' : r.monthsLeft < 1 ? 'bad' : r.monthsLeft < cover ? 'warn' : 'good';
                  return (
                    <tr key={r.productId}>
                      <th><Link href={`/products/${r.productId}`}>{r.name}</Link></th>
                      <td className="money">{N(r.stock)}</td>
                      <td className="money">{N(r.perMonth)}</td>
                      <td className={`ro-l ${tone}`}>{r.monthsLeft === null ? '—' : r.monthsLeft >= 24 ? '24+' : r.monthsLeft.toFixed(1)} {t(loc, 'mo')}</td>
                      <td className="money"><b>{r.order ? N(r.order) : '—'}</b></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="bs-note">{t(loc, 'Sells / month is the average from the sales summary. Stock is what the system shows now, so record sales and new stock to keep this right.')}</p>
          </section>
        </>
      )}
    </div>
  );
}
