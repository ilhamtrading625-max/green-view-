import Link from 'next/link';
import { notFound } from 'next/navigation';
import { pageGuard, dbReady, locale } from '@/lib/server/context.ts';
import { accountLines, distributorBalances, expenseCodes, expensesByAccount, profitByMonth, stockByProduct, stockLevel } from '@/lib/core/dashboard.ts';
import { ACC } from '@/lib/core/catalog.ts';
import { amt, todayLocal } from '@/lib/core/util.ts';
import { t } from '@/lib/i18n.ts';

export const metadata = { title: 'Details' };
const A = (v: number) => amt(v, false).replace(/\.00$/, '');
const TITLES: Record<string, string> = { stock: 'Stock in hand', cash: 'Cash and bank', distributors: 'Distributor accounts', profit: 'Gross profit', expenses: 'Expenses this month' };

// What is behind each dashboard tile.
export default async function TileDetail({ params, searchParams }: { params: Promise<{ detail: string }>; searchParams: Promise<{ ok?: string }> }) {
  const { detail } = await params;
  const { ok } = await searchParams;
  if (!TITLES[detail]) notFound();
  const { user, perms } = await pageGuard(detail === 'profit' ? 'reports.profit' : 'accounts.view');
  const loc = await locale();
  const db = await dbReady();
  const today = todayLocal();
  const monthStart = today.slice(0, 8) + '01';

  let body: React.ReactNode = null;
  let total: React.ReactNode = null;

  if (detail === 'stock') {
    const rows = [...(await stockByProduct(db))].sort((x, y) => y.qty - x.qty);
    const sum = rows.reduce((t2, r) => t2 + r.value, 0);
    const pcs = rows.reduce((t2, r) => t2 + r.qty, 0);
    const maxQty = Math.max(1, ...rows.map((r) => r.qty));
    const lowCount = rows.filter((r) => stockLevel(r.qty, r.minStock) === 'low').length;
    const LEVEL = { good: t(loc, 'Good'), ok: t(loc, 'OK'), low: t(loc, 'Low') };
    total = <><b className="money">{pcs.toLocaleString('en-US')} {t(loc, 'pcs')}</b><small>{rows.length} {t(loc, 'Products')} · AFN {A(sum)}{lowCount ? ` · ${lowCount} ${t(loc, 'low')}` : ''}</small></>;
    body = rows.length === 0 ? <p className="muted">{t(loc, 'No entries yet.')}</p> : rows.map((r) => {
      const lv = stockLevel(r.qty, r.minStock);
      return (
        <Link key={r.id} href={`/products/${r.id}`} className="sq-row">
          {r.imageId ? <img src={`/media/product/${r.imageId}`} alt="" loading="lazy" /> : <span className="sq-ph" aria-hidden="true">{r.name.slice(0, 1)}</span>}
          <span className="sq-n">{r.name}</span>
          <span className="sq-q"><small>{t(loc, 'pcs')}</small><b className="money">{r.qty.toLocaleString('en-US')}</b><span className={`sq-tag ${lv}`}>{LEVEL[lv]}</span></span>
          <span className="sq-bar"><i className={lv === 'low' ? 'low' : ''} style={{ width: `${Math.max(2, (r.qty / maxQty) * 100)}%` }} /></span>
        </Link>
      );
    });
  } else if (detail === 'cash') {
    const lines = await accountLines(db, [ACC.cash, ACC.bank]);
    const cash = (await accountLines(db, [ACC.cash])).at(-1)?.balance ?? 0;
    const bank = (await accountLines(db, [ACC.bank])).at(-1)?.balance ?? 0;
    total = <><b className="money">AFN {A(cash + bank)}</b><small>{t(loc, 'Cash')} {A(cash)} · {t(loc, 'Bank')} {A(bank)}</small></>;
    const canImport = user.user_type === 'owner' || perms.has('imports.upload');
    body = (
      <>
        {canImport && <Link className="btn secondary small" href="/cash-book" style={{ alignSelf: 'flex-start' }}>{t(loc, 'Import cash book')}</Link>}
        {lines.length === 0 ? <p className="muted">{t(loc, 'No entries yet.')}</p> : [...lines].reverse().map((l, i) => <Line key={i} l={l} />)}
      </>
    );
  } else if (detail === 'distributors') {
    const rows = await distributorBalances(db);
    const owed = rows.reduce((s, r) => s + Math.max(0, r.balance), 0);
    const adv = rows.reduce((s, r) => s + Math.max(0, -r.balance), 0);
    total = <><b className="money">AFN {A(owed - adv)}</b><small>{t(loc, 'owed to us')} {A(owed)} · {t(loc, 'advance held')} {A(adv)}</small></>;
    body = rows.length === 0 ? <p className="muted">{t(loc, 'No distributors yet.')}</p> : rows.map((r) => (
      <div key={r.id} className="bx-row">
        <div><b>{r.name}</b><span>{r.phone ?? ''}</span></div>
        <b className={`money ${r.balance < 0 ? 'minus' : ''}`}>{r.balance < 0 ? '−' : ''}{A(Math.abs(r.balance))}</b>
      </div>
    ));
  } else if (detail === 'profit') {
    const rows = await profitByMonth(db, 6, today);
    total = <><b className="money">AFN {A(rows[0].gross)}</b><small>{t(loc, 'this month')}</small></>;
    body = rows.map((r) => (
      <div key={r.month} className="bx-row">
        <div><b dir="ltr">{r.month}</b><span>{t(loc, 'Sales')} {A(r.sales)} · {t(loc, 'Cost')} {A(r.cogs)}</span></div>
        <b className={`money ${r.gross < 0 ? 'minus' : ''}`}>{A(r.gross)}</b>
      </div>
    ));
  } else if (detail === 'expenses') {
    const byAcc = await expensesByAccount(db, monthStart, today);
    const codes = await expenseCodes(db);
    const lines = codes.length ? await accountLines(db, codes, monthStart, today) : [];
    const sum = byAcc.reduce((s, r) => s + r.amount, 0);
    total = <><b className="money">AFN {A(sum)}</b><small>{t(loc, 'this month')}</small></>;
    body = (
      <>
        {byAcc.map((r) => <div key={r.code} className="bx-row"><div><b>{t(loc, r.name)}</b></div><b className="money">{A(r.amount)}</b></div>)}
        {lines.length > 0 && <h3>{t(loc, 'Entries in this system')}</h3>}
        {[...lines].reverse().map((l, i) => <Line key={i} l={l} />)}
        {byAcc.length === 0 && <p className="muted">{t(loc, 'No entries yet.')}</p>}
      </>
    );
  }

  return (
    <div className="bx">
      <div className="bx-head">
        <h1>{t(loc, TITLES[detail])}</h1>
        <Link className="bx-rates" href="/dashboard">← {t(loc, 'Dashboard')}</Link>
      </div>
      {ok && <div className="alert ok">{ok}</div>}
      <section className="bx-balance">{total}</section>
      <section className="bx-month">{body}</section>
    </div>
  );
}

function Line({ l }: { l: { date: string; entryNo: string; memo: string; account: string; debit: number; credit: number; balance: number; reversed: boolean } }) {
  return (
    <div className="bx-row" style={l.reversed ? { opacity: 0.5 } : undefined}>
      <div><b>{l.memo}</b><span>{l.date} · {l.entryNo} · {l.account}</span></div>
      <span className="bx-amt">
        <b className={`money ${l.credit > 0 ? 'minus' : ''}`}>{l.debit > 0 ? `+${A(l.debit)}` : `−${A(l.credit)}`}</b>
        <small className="money">{A(l.balance)}</small>
      </span>
    </div>
  );
}
