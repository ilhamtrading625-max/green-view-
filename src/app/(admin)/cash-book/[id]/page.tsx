import Link from 'next/link';
import { notFound } from 'next/navigation';
import { pageGuard, dbReady, locale } from '@/lib/server/context.ts';
import { cashBookSummary } from '@/lib/core/cash-import.ts';
import { amt } from '@/lib/core/util.ts';
import { t } from '@/lib/i18n.ts';
import { confirmCashBook } from '../actions.ts';

export const metadata = { title: 'Check cash book' };
const A = (v: number) => amt(v, false);
const KIND: Record<string, string> = { opening: 'Opening cash balance', customer: 'Received from customers', cash_sale: 'Cash sales', expense: 'Expenses', staff: 'Staff (salary and advances)', owner: 'Owner', other: 'Other' };

export default async function CashBookPreview({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const { user, perms } = await pageGuard('imports.view');
  const id = Number((await params).id);
  const sp = await searchParams;
  const loc = await locale();
  const s = await cashBookSummary(await dbReady(), id);
  if (!s) notFound();
  const canPost = (user.user_type === 'owner' || perms.has('imports.post')) && s.status === 'validated' && !s.alreadyPosted;

  return (
    <div className="bx">
      <div className="bx-head">
        <h1>{t(loc, 'Check cash book')}</h1>
        <Link className="bx-rates" href="/dashboard/cash">← {t(loc, 'Cash and bank')}</Link>
      </div>
      {sp.error && <div className="alert error">{sp.error}</div>}
      {s.status === 'posted' && <div className="alert ok">{t(loc, 'This cash book has already been saved.')}</div>}
      {s.alreadyPosted && s.status !== 'posted' && <div className="alert error">{t(loc, 'A cash book has already been saved once.')}</div>}
      {s.errors.length > 0 && (
        <div className="alert error">
          <b>{t(loc, 'Nothing was saved. Please fix these problems and upload again:')}</b>
          <ul style={{ margin: '8px 0 0', paddingInlineStart: 18 }}>{s.errors.slice(0, 50).map((e, i) => <li key={i}>{e}</li>)}</ul>
        </div>
      )}
      <section className="bx-balance">
        <span>{t(loc, 'Cash in hand at the end')} · <span dir="ltr">{s.to}</span></span>
        <b className="money">AFN {A(s.closing)}</b>
        <small>{t(loc, 'Opening')} {A(s.opening)} · {t(loc, 'Received')} {A(s.totalIn)} · {t(loc, 'Paid')} {A(s.totalOut)}</small>
        <small>{s.count} {t(loc, 'lines')} · <span dir="ltr">{s.from} → {s.to}</span> · {s.fileName}</small>
      </section>
      {canPost && (
        <form action={confirmCashBook} className="form card">
          <input type="hidden" name="batch" value={s.id} />
          <p style={{ margin: 0 }}>{t(loc, 'Check that the end balance matches your cash book, then save. Each line is booked as cash received or paid.')}</p>
          {s.newCustomers.length > 0 && <p className="muted" style={{ margin: 0 }}>{s.newCustomers.length} {t(loc, 'new customers will be created')}: {s.newCustomers.join('، ')}</p>}
          <button className="btn" type="submit">{t(loc, 'Save cash book now')}</button>
        </form>
      )}
      <section className="bx-month">
        {s.groups.map((g) => (
          <div className="bx-row" key={`${g.kind}${g.account}${g.type}`}>
            <div><b>{t(loc, KIND[g.kind] ?? g.kind)}</b><span>{t(loc, g.accountName)} ({g.account}) · {g.count} {t(loc, 'lines')}</span></div>
            <b className={`money ${g.type === 'out' ? 'minus' : ''}`}>{g.type === 'out' ? '−' : '+'}{A(g.total)}</b>
          </div>
        ))}
      </section>
      <h3>{t(loc, 'All lines')}</h3>
      <section className="bx-month">
        {s.rows.map((r) => (
          <div className="bx-row" key={r.line}>
            <div><b>{r.kind === 'opening' ? t(loc, 'Opening cash balance') : r.name}</b><span><span dir="ltr">{r.date}</span>{r.note ? ` · ${r.note}` : ''} · {t(loc, KIND[r.kind] ?? r.kind)}</span></div>
            <b className={`money ${r.type === 'out' ? 'minus' : ''}`}>{r.type === 'out' ? '−' : '+'}{A(r.amount)}</b>
          </div>
        ))}
      </section>
    </div>
  );
}
