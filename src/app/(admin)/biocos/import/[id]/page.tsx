import Link from 'next/link';
import { notFound } from 'next/navigation';
import { pageGuard, dbReady, locale } from '@/lib/server/context.ts';
import { stagedSummary } from '@/lib/core/supplier-import.ts';
import { rateOn } from '@/lib/core/fx.ts';
import { amt } from '@/lib/core/util.ts';
import { t } from '@/lib/i18n.ts';
import { confirmStatement } from '../../import-actions.ts';

export const metadata = { title: 'Check statement before import' };
const P = (v: number) => amt(v, false);
const TYPE: Record<string, string> = { invoice: 'Invoices', receipt: 'Payments', credit_note: 'Credit notes', credit_adjustment: 'Credit adjustments' };

export default async function ImportPreview({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const { user, perms } = await pageGuard('imports.view');
  const id = Number((await params).id);
  const sp = await searchParams;
  const loc = await locale();
  const db = await dbReady();
  const s = await stagedSummary(db, id);
  if (!s) notFound();
  const latest = s.last ? await rateOn(db, 'PKR', s.last) : null;
  const canPost = (user.user_type === 'owner' || perms.has('imports.post')) && s.status === 'validated';

  return (
    <>
      <div className="top">
        <h1 style={{ margin: 0 }}>{t(loc, 'Check statement before import')}</h1>
        <Link className="btn secondary small" href="/biocos">← {t(loc, 'Biocos account')}</Link>
      </div>
      {sp.error && <div className="alert error">{sp.error}</div>}
      {s.status === 'posted' && <div className="alert ok">{t(loc, 'This file has already been imported.')}</div>}
      {s.errors.length > 0 && (
        <div className="alert error">
          <b>{t(loc, 'Nothing was saved. Please fix these problems and upload again:')}</b>
          <ul style={{ margin: '8px 0 0', paddingInlineStart: 18 }}>{s.errors.slice(0, 50).map((e, i) => <li key={i}>{e}</li>)}</ul>
        </div>
      )}

      <div className="tiles" style={{ marginTop: 0 }}>
        <div className="tile"><span className="lbl">{t(loc, 'File')}</span><span className="val" style={{ fontSize: 15 }}>{s.fileName}</span><span className="note">{s.first} → {s.last}</span></div>
        <div className="tile"><span className="lbl">{t(loc, 'Documents')}</span><span className="val">{s.docs}</span>
          <span className="note">{Object.entries(s.byType).map(([k, v]) => `${t(loc, TYPE[k] ?? k)} ${v}`).join(' · ')}</span></div>
        <div className="tile"><span className="lbl">{t(loc, 'Closing balance')} (PKR)</span><span className="val money">{P(s.closing)}</span>
          <span className="note">{t(loc, 'Opening')} {P(s.opening)}</span></div>
        {s.duplicates > 0 && <div className="tile"><span className="lbl">{t(loc, 'Already imported (will be skipped)')}</span><span className="val">{s.duplicates}</span></div>}
      </div>

      <h2>{t(loc, 'Totals by year (check against the Biocos statement)')}</h2>
      <div className="table-wrap">
        <table>
          <thead><tr><th>{t(loc, 'Year')}</th><th className="num">{t(loc, 'Purchases')}</th><th className="num">{t(loc, 'Payments')}</th><th className="num">{t(loc, 'Credit notes / adj.')}</th><th className="num">{t(loc, 'Closing')}</th></tr></thead>
          <tbody>
            {s.byYear.map((y) => (
              <tr key={y.year}><td>{y.year}</td><td className="num money">{P(y.sales)}<div className="muted" style={{ fontSize: 12 }}>{y.invoices} {t(loc, 'invoices')}</div></td>
                <td className="num money">{P(y.payments)}<div className="muted" style={{ fontSize: 12 }}>{y.receipts}</div></td><td className="num money">{P(y.credits)}</td><td className="num money"><b>{P(y.closing)}</b></td></tr>
            ))}
          </tbody>
        </table>
      </div>

      {s.warnings.length > 0 && (
        <>
          <h2>{t(loc, 'Notes found in the statement')}</h2>
          <div className="alert" style={{ background: 'var(--amber-soft)', color: 'var(--amber-ink)' }}>
            <ul style={{ margin: 0, paddingInlineStart: 18 }}>{s.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>
            <p style={{ margin: '8px 0 0', fontSize: 13 }}>{t(loc, 'These are kept exactly as Biocos printed them. They do not stop the import.')}</p>
          </div>
        </>
      )}

      {s.newProducts.length > 0 && (
        <>
          <h2>{t(loc, 'New products that will be created')} ({s.newProducts.length})</h2>
          <p className="muted" style={{ marginTop: -6 }}>{t(loc, 'Created without prices. Add retail and distributor prices later on the Products page.')}</p>
          <div className="card" style={{ columns: '220px', fontSize: 13 }}>{s.newProducts.map((p) => <div key={p}>{p}</div>)}</div>
        </>
      )}

      {canPost && (
        <form action={confirmStatement} className="form card" style={{ marginTop: 20 }}>
          <h2 style={{ marginTop: 0 }}>{t(loc, 'Confirm import')}</h2>
          <input type="hidden" name="batch" value={s.id} />
          <p style={{ margin: 0 }}>
            {t(loc, 'The closing balance becomes the opening balance of the Biocos account on')} <b>{s.last}</b>.
            {' '}{t(loc, 'Enter the rate on that day to value it in AFN:')}
          </p>
          <label>{t(loc, 'AFN for 1,000 PKR on')} {s.last}
            <input name="per1000" type="number" step="0.0001" min="0" inputMode="decimal" required defaultValue={latest ? (latest.rate * 1000).toFixed(2) : ''} />
          </label>
          <button className="btn" type="submit">{t(loc, 'Import now')}</button>
        </form>
      )}
    </>
  );
}
