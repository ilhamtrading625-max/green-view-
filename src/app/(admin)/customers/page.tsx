import Link from 'next/link';
import { pageGuard, dbReady, locale } from '@/lib/server/context.ts';
import { listCustomers } from '@/lib/core/customers.ts';
import { amt } from '@/lib/core/util.ts';
import { t } from '@/lib/i18n.ts';
import { addCustomer } from './actions.ts';

export const metadata = { title: 'Customers' };
const A = (v: number) => amt(v, false).replace(/\.00$/, '');

export default async function CustomersPage({ searchParams }: { searchParams: Promise<{ q?: string; show?: string; error?: string; ok?: string; add?: string }> }) {
  const { user, perms } = await pageGuard('customers.view');
  const sp = await searchParams;
  const loc = await locale();
  const db = await dbReady();
  const owner = user.user_type === 'owner';
  const canCreate = owner || perms.has('customers.create');
  const canImport = owner || perms.has('imports.upload');
  const show = sp.show === 'all' ? 'all' : 'owing';
  const all = await listCustomers(db, user, { q: sp.q });
  const rows = show === 'owing' ? all.filter((c) => c.balance !== 0) : all;
  const owed = all.reduce((s, c) => s + Math.max(0, c.balance), 0);
  const owing = all.filter((c) => c.balance > 0).length;
  const q = (s: string) => `/customers?${new URLSearchParams({ ...(sp.q ? { q: sp.q } : {}), ...(s === 'all' ? { show: 'all' } : {}) })}`;

  return (
    <div className="bx">
      <div className="bx-head">
        <h1>{t(loc, 'Customers')}</h1>
        {canImport && <Link className="bx-rates" href="/customers/opening">{t(loc, 'Opening balances')}</Link>}
      </div>
      {sp.error && <div className="alert error">{sp.error}</div>}
      {sp.ok && <div className="alert ok">{sp.ok}</div>}

      <section className="bx-balance">
        <span>{t(loc, 'Customers owe us')}</span>
        <b className="money">AFN {A(owed)}</b>
        <small>{owing} {t(loc, 'customers with a balance')} · {all.length} {t(loc, 'in total')}</small>
      </section>

      <form method="get" className="filters">
        <input name="q" defaultValue={sp.q ?? ''} placeholder={t(loc, 'Search name, phone or address')} aria-label={t(loc, 'Search')} />
        {show === 'all' && <input type="hidden" name="show" value="all" />}
        <button className="btn" type="submit">{t(loc, 'Search')}</button>
      </form>
      <nav className="bx-kinds">
        <Link href={q('owing')} className={show === 'owing' ? 'on' : ''}>{t(loc, 'With balance')}</Link>
        <Link href={q('all')} className={show === 'all' ? 'on' : ''}>{t(loc, 'All')} {all.length}</Link>
      </nav>

      {canCreate && (
        <details className="card actionbox" open={sp.add === '1'}>
          <summary><b>＋ {t(loc, 'Add customer')}</b></summary>
          <form action={addCustomer} className="form" style={{ marginTop: 14 }}>
            <label>{t(loc, 'Name')}<input name="name" required maxLength={150} /></label>
            <div className="grid2">
              <label>{t(loc, 'Phone')}<input name="phone" inputMode="tel" maxLength={30} /></label>
              <label>{t(loc, 'Type')}<select name="customer_type" defaultValue="credit"><option value="credit">{t(loc, 'Credit (on account)')}</option><option value="cash">{t(loc, 'Cash')}</option></select></label>
            </div>
            <label>{t(loc, 'Address')}<input name="address" maxLength={500} /></label>
            <button className="btn" type="submit">{t(loc, 'Save')}</button>
          </form>
        </details>
      )}

      {rows.length === 0 ? (
        <div className="card"><p className="empty">{sp.q ? t(loc, 'No customers match your search.') : t(loc, 'No customers yet. Upload the opening balances or add a customer.')}</p></div>
      ) : (
        <section className="bx-month">
          {rows.map((c) => (
            <Link key={c.id} href={`/customers/${c.id}`} className="bx-row" style={{ textDecoration: 'none', color: 'inherit' }}>
              <div><b>{c.name}</b><span>{[c.phone, c.address].filter(Boolean).join(' · ') || c.code}</span></div>
              <b className={`money ${c.balance < 0 ? 'minus' : ''}`}>{c.balance < 0 ? '−' : ''}{A(Math.abs(c.balance))}</b>
            </Link>
          ))}
        </section>
      )}
    </div>
  );
}
