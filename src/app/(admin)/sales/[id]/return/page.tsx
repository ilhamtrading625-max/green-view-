import Link from 'next/link';
import { notFound } from 'next/navigation';
import { pageGuard, dbReady, locale } from '@/lib/server/context.ts';
import { getSale } from '@/lib/core/sales.ts';
import { amt } from '@/lib/core/util.ts';
import { t } from '@/lib/i18n.ts';
import { saveReturn } from '../../actions.ts';

export const metadata = { title: 'Goods return' };

export default async function SaleReturn({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const { user } = await pageGuard('sales.create');
  const sp = await searchParams;
  const loc = await locale();
  const s = await getSale(await dbReady(), user, Number((await params).id));
  if (!s) notFound();
  return (
    <div className="bx">
      <div className="bx-head"><h1>{t(loc, 'Goods return')} · <span dir="ltr">{s.invoiceNo}</span></h1><Link className="bx-rates" href={`/sales/${s.id}`}>← {t(loc, 'Bill')}</Link></div>
      {sp.error && <div className="alert error">{sp.error}</div>}
      <form action={saveReturn} className="form card">
        <input type="hidden" name="sale" value={s.id} />
        <p className="muted" style={{ margin: 0 }}>{t(loc, 'Enter how many pieces of each product come back. They go back into stock.')}</p>
        {s.items.filter((i) => i.qty > i.returned).map((i) => (
          <label key={i.id}>{i.name} <small className="muted">({t(loc, 'sold')} {i.qty}{i.returned ? `, ${t(loc, 'returned')} ${i.returned}` : ''} · {amt(i.price, false)})</small>
            <input name={`q_${i.id}`} inputMode="numeric" placeholder="0" />
          </label>
        ))}
        <label>{t(loc, 'Cash paid back to the customer')}<input name="refund" inputMode="decimal" placeholder="0" /></label>
        <small className="muted">{s.customerId ? t(loc, 'Whatever is not paid back in cash is taken off the customer account.') : t(loc, 'Cash sale: pay the full value back in cash.')}</small>
        <label>{t(loc, 'Reason')}<input name="reason" maxLength={500} /></label>
        <button className="btn" type="submit">{t(loc, 'Save return')}</button>
      </form>
    </div>
  );
}
