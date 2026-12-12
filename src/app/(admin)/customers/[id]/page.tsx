import Link from 'next/link';
import { notFound } from 'next/navigation';
import { pageGuard, dbReady, locale } from '@/lib/server/context.ts';
import { customerStatement, getCustomer } from '@/lib/core/customers.ts';
import { amt } from '@/lib/core/util.ts';
import { t } from '@/lib/i18n.ts';
import { saveCustomer } from '../actions.ts';

export const metadata = { title: 'Customer' };
const A = (v: number) => amt(v, false).replace(/\.00$/, '');

export default async function CustomerPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string; ok?: string }> }) {
  const { user, perms } = await pageGuard('customers.view');
  const id = Number((await params).id);
  const sp = await searchParams;
  const loc = await locale();
  const db = await dbReady();
  const c = await getCustomer(db, user, id);
  if (!c) notFound();
  const st = await customerStatement(db, user, id);
  const canEdit = user.user_type === 'owner' || perms.has('customers.edit');
  const wa = c.phone ? c.phone.replace(/^0/, '93') : '';

  return (
    <div className="bx">
      <div className="bx-head">
        <h1 style={{ fontSize: 19 }}>{c.name}</h1>
        <Link className="bx-rates" href="/customers">← {t(loc, 'Customers')}</Link>
      </div>
      {sp.error && <div className="alert error">{sp.error}</div>}
      {sp.ok && <div className="alert ok">{sp.ok}</div>}

      <section className="bx-balance">
        <span>{c.balance >= 0 ? t(loc, 'Owes us') : t(loc, 'Advance with us')}</span>
        <b className="money">AFN {A(Math.abs(c.balance))}</b>
        <small>{c.code}{c.phone ? ` · ${c.phone}` : ''}{c.address ? ` · ${c.address}` : ''}</small>
      </section>
      {c.phone && (
        <div className="bx-actions">
          <a className="btn soft" href={`tel:${c.phone}`}>{t(loc, 'Call')}</a>
          <a className="btn soft" href={`https://wa.me/${wa}`} target="_blank" rel="noopener noreferrer">WhatsApp</a>
        </div>
      )}

      <section className="bx-month">
        <h3>{t(loc, 'Statement')}</h3>
        {st.length === 0 && <p className="muted">{t(loc, 'No entries yet.')}</p>}
        {[...st].reverse().map((l, i) => (
          <div className="bx-row" key={i} style={l.status === 'reversed' ? { opacity: 0.5 } : undefined}>
            <div><b>{l.memo}</b><span>{l.date} · {l.entryNo}</span></div>
            <span className="bx-amt">
              <b className={`money ${l.credit > 0 ? 'minus' : ''}`}>{l.debit > 0 ? `+${A(l.debit)}` : `−${A(l.credit)}`}</b>
              <small className="money">{A(l.balance)}</small>
            </span>
          </div>
        ))}
      </section>

      {canEdit && (
        <details className="card actionbox">
          <summary><b>{t(loc, 'Edit details')}</b></summary>
          <form action={saveCustomer} className="form" style={{ marginTop: 14 }}>
            <input type="hidden" name="id" value={c.id} />
            <label>{t(loc, 'Name')}<input name="name" required maxLength={150} defaultValue={c.name} /></label>
            <div className="grid2">
              <label>{t(loc, 'Phone')}<input name="phone" inputMode="tel" maxLength={30} defaultValue={c.phone ?? ''} /></label>
              <label>{t(loc, 'Type')}<select name="customer_type" defaultValue={c.customer_type}><option value="credit">{t(loc, 'Credit (on account)')}</option><option value="cash">{t(loc, 'Cash')}</option></select></label>
            </div>
            <label>{t(loc, 'Address')}<input name="address" maxLength={500} defaultValue={c.address ?? ''} /></label>
            <button className="btn" type="submit">{t(loc, 'Save')}</button>
          </form>
        </details>
      )}
    </div>
  );
}
