import Link from 'next/link';
import { notFound } from 'next/navigation';
import { pageGuard, dbReady, locale } from '@/lib/server/context.ts';
import { receivablesSummary } from '@/lib/core/customers.ts';
import { amt } from '@/lib/core/util.ts';
import { t } from '@/lib/i18n.ts';
import { confirmReceivables } from '../../actions.ts';

export const metadata = { title: 'Check customer balances' };
const A = (v: number) => amt(v, false).replace(/\.00$/, '');

export default async function ReceivablesPreview({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const { user, perms } = await pageGuard('imports.view');
  const id = Number((await params).id);
  const sp = await searchParams;
  const loc = await locale();
  const s = await receivablesSummary(await dbReady(), id);
  if (!s) notFound();
  const canPost = (user.user_type === 'owner' || perms.has('imports.post')) && s.status === 'validated' && !s.alreadyPosted;
  const newOnes = s.rows.filter((r) => !r.existing).length;

  return (
    <div className="bx">
      <div className="bx-head">
        <h1>{t(loc, 'Check customer balances')}</h1>
        <Link className="bx-rates" href="/customers">← {t(loc, 'Customers')}</Link>
      </div>
      {sp.error && <div className="alert error">{sp.error}</div>}
      {s.status === 'posted' && <div className="alert ok">{t(loc, 'This list has already been saved.')}</div>}
      {s.alreadyPosted && s.status !== 'posted' && <div className="alert error">{t(loc, 'Customer opening balances have already been saved once.')}</div>}
      {s.errors.length > 0 && (
        <div className="alert error">
          <b>{t(loc, 'Nothing was saved. Please fix these problems and upload again:')}</b>
          <ul style={{ margin: '8px 0 0', paddingInlineStart: 18 }}>{s.errors.slice(0, 50).map((e, i) => <li key={i}>{e}</li>)}</ul>
        </div>
      )}
      <section className="bx-balance">
        <span>{t(loc, 'Total owed to us')} · {s.date}</span>
        <b className="money">AFN {A(s.total)}</b>
        <small>{s.rows.length} {t(loc, 'customers')}{newOnes ? ` · ${newOnes} ${t(loc, 'new')}` : ''} · {s.fileName}</small>
      </section>
      {canPost && (
        <form action={confirmReceivables} className="form card">
          <input type="hidden" name="batch" value={s.id} />
          <p style={{ margin: 0 }}>{t(loc, 'Check that the total matches your list, then save. Each balance is booked as money the customer owes us.')}</p>
          <button className="btn" type="submit">{t(loc, 'Save balances now')}</button>
        </form>
      )}
      <section className="bx-month">
        {s.rows.map((r) => (
          <div className="bx-row" key={r.line}>
            <div><b>{r.no ? `${r.no}. ` : ''}{r.name}{!r.existing && <span className="chip" style={{ marginInlineStart: 6 }}>{t(loc, 'new')}</span>}</b><span>{[r.phone, r.address].filter(Boolean).join(' · ')}</span></div>
            <b className={`money ${r.balance < 0 ? 'minus' : ''}`}>{A(r.balance)}</b>
          </div>
        ))}
      </section>
    </div>
  );
}
