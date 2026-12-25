import Link from 'next/link';
import { pageGuard, dbReady, locale } from '@/lib/server/context.ts';
import { expensesByAccount } from '@/lib/core/dashboard.ts';
import { expenseCategories, expenseLines } from '@/lib/core/expenses.ts';
import { amt, todayLocal } from '@/lib/core/util.ts';
import { t } from '@/lib/i18n.ts';
import { saveExpense } from './actions.ts';

export const metadata = { title: 'Expenses' };
const A = (v: number) => amt(v, false);

function period(when: string, today: string): [string, string] {
  const y = Number(today.slice(0, 4)); const m = Number(today.slice(5, 7));
  if (when === 'last') {
    const py = m === 1 ? y - 1 : y; const pm = m === 1 ? 12 : m - 1;
    const end = new Date(Date.UTC(py, pm, 0)).toISOString().slice(0, 10);
    return [`${py}-${String(pm).padStart(2, '0')}-01`, end];
  }
  if (when === 'all') return ['2000-01-01', today];
  return [today.slice(0, 8) + '01', today];
}

export default async function ExpensesPage({ searchParams }: { searchParams: Promise<{ when?: string; c?: string; add?: string; ok?: string; error?: string }> }) {
  const { user, perms } = await pageGuard('expenses.view');
  const sp = await searchParams;
  const loc = await locale();
  const db = await dbReady();
  const today = todayLocal();
  const when = sp.when === 'last' || sp.when === 'all' ? sp.when : 'month';
  const [from, to] = period(when, today);
  const groups = await expensesByAccount(db, from, to);
  const total = groups.reduce((s, g) => s + g.amount, 0);
  const max = Math.max(1, ...groups.map((g) => g.amount));
  const lines = await expenseLines(db, from, to, sp.c || undefined);
  const cats = await expenseCategories(db);
  const canAdd = user.user_type === 'owner' || perms.has('expenses.create');
  const href = (w: string, c?: string) => `/expenses?${new URLSearchParams({ when: w, ...(c ? { c } : {}) })}`;
  const label = loc === 'en' ? (n: { name: string }) => n.name : (n: { name: string; nameUr: string | null }) => n.nameUr || n.name;

  return (
    <div className="bx">
      <div className="bx-head"><h1>{t(loc, 'Expenses')}</h1></div>
      {sp.error && <div className="alert error">{sp.error}</div>}
      {sp.ok && <div className="alert ok">{t(loc, sp.ok)}</div>}
      <div className="sx-tabs">
        {(['month', 'last', 'all'] as const).map((w) => <Link key={w} className={when === w ? 'on' : ''} href={href(w)}>{t(loc, w === 'month' ? 'This month' : w === 'last' ? 'Last month' : 'All')}</Link>)}
      </div>
      <section className="bx-balance">
        <span>{t(loc, 'Total expenses')} · <span dir="ltr">{when === 'all' ? t(loc, 'All') : `${from} → ${to}`}</span></span>
        <b className="money">AFN {A(total)}</b>
        <small>{groups.length} {t(loc, 'expense types')}</small>
      </section>

      {canAdd && (
        <details className="card ex-add" open={!!sp.add}>
          <summary>+ {t(loc, 'Add expense')}</summary>
          <form action={saveExpense} className="form">
            <div className="grid2">
              <label>{t(loc, 'Date')}<input type="date" name="date" defaultValue={today} required /></label>
              <label>{t(loc, 'Amount')} (AFN)<input name="amount" inputMode="decimal" required /></label>
            </div>
            <label>{t(loc, 'Expense type')}
              <select name="category" required defaultValue="">
                <option value="" disabled>—</option>
                {cats.map((c) => <option key={c.id} value={c.id}>{label(c)}</option>)}
              </select>
            </label>
            <label>{t(loc, 'Details')}<input name="description" maxLength={255} required placeholder={t(loc, 'e.g. lunch for 3 staff')} /></label>
            <label>{t(loc, 'Paid from')}
              <select name="method" defaultValue="cash"><option value="cash">{t(loc, 'Cash')}</option><option value="bank">{t(loc, 'Bank')}</option></select>
            </label>
            <button className="btn" type="submit">{t(loc, 'Save expense')}</button>
          </form>
        </details>
      )}

      <section className="sq-card ex-groups">
        {groups.length === 0 && <p className="muted">{t(loc, 'No expenses in this period.')}</p>}
        {groups.map((g) => (
          <Link key={g.code} href={href(when, sp.c === g.code ? undefined : g.code)} className={`ex-g ${sp.c === g.code ? 'on' : ''}`}>
            <span className="ex-n">{t(loc, g.name)}</span>
            <b className="money">{A(g.amount)}</b>
            <span className="sq-bar"><i style={{ width: `${Math.max(2, (g.amount / max) * 100)}%` }} /></span>
          </Link>
        ))}
      </section>

      <h3>{sp.c ? t(loc, groups.find((g) => g.code === sp.c)?.name ?? '') : t(loc, 'All entries')}</h3>
      <section className="bx-month">
        {lines.length === 0 && <p className="muted">{t(loc, 'No entries yet.')}</p>}
        {lines.map((l, i) => (
          <div className="bx-row" key={i}>
            <div><b>{l.memo}</b><span><span dir="ltr">{l.date}</span> · {t(loc, l.account)}</span></div>
            <b className="money minus">{A(l.amount)}</b>
          </div>
        ))}
      </section>
    </div>
  );
}
