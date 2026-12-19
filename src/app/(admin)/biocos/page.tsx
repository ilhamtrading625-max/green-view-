import Link from 'next/link';
import { redirect } from 'next/navigation';
import { pageGuard, dbReady, currentUser, locale } from '@/lib/server/context.ts';
import { CHANNELS, paySupplier, rateOn, supplierFx, supplierOpening, supplierStatement, type Channel } from '@/lib/core/fx.ts';
import { amt, amtRate, BusinessError, todayLocal } from '@/lib/core/util.ts';
import { t } from '@/lib/i18n.ts';
import { supplierHistory } from '@/lib/core/supplier-import.ts';
import { uploadStatement } from './import-actions.ts';

export const metadata = { title: 'Biocos account' };

async function biocosId(): Promise<number> {
  const s = await (await dbReady()).one<{ id: number }>("SELECT id FROM suppliers WHERE code = 'BIOCOS'");
  if (!s) throw new BusinessError('not_found', 'Biocos supplier not found.');
  return s.id;
}

function back(e: unknown): never {
  if (e instanceof BusinessError) redirect(`/biocos?error=${encodeURIComponent(e.message)}`);
  throw e;
}

async function pay(form: FormData): Promise<void> {
  'use server';
  const user = await currentUser();
  let msg = '';
  try {
    if (!user) throw new BusinessError('unauthenticated', 'Please sign in.');
    const r = await paySupplier(await dbReady(), user, {
      supplierId: await biocosId(),
      date: String(form.get('date') ?? ''),
      amountFc: Number(form.get('amount_pkr') || 0),
      baseAmount: Number(form.get('amount_afn') || 0),
      channel: String(form.get('channel')) as Channel,
      paidFrom: form.get('paid_from') === 'bank' ? 'bank' : 'cash',
      fee: Number(form.get('fee') || 0),
      reference: String(form.get('reference') ?? ''),
      notes: String(form.get('notes') ?? ''),
    });
    msg = `Payment ${r.voucherNo} saved.` + (r.fxResult > 0 ? ` Exchange loss AFN ${r.fxResult.toLocaleString('en-US')}.` : r.fxResult < 0 ? ` Exchange gain AFN ${(-r.fxResult).toLocaleString('en-US')}.` : '');
  } catch (e) {
    back(e);
  }
  redirect(`/biocos?ok=${encodeURIComponent(msg)}`);
}

async function opening(form: FormData): Promise<void> {
  'use server';
  const user = await currentUser();
  try {
    if (!user) throw new BusinessError('unauthenticated', 'Please sign in.');
    const per1000 = Number(form.get('per1000') || 0);
    await supplierOpening(await dbReady(), user, {
      supplierId: await biocosId(), date: String(form.get('date') ?? ''),
      amountFc: Number(form.get('amount_pkr') || 0) * (form.get('direction') === 'advance' ? -1 : 1),
      rate: per1000 > 0 ? per1000 / 1000 : null, note: String(form.get('note') ?? ''),
    });
  } catch (e) {
    back(e);
  }
  redirect(`/biocos?ok=${encodeURIComponent('Opening balance saved.')}`);
}

const PKR = (v: number) => `PKR ${amt(v, false).replace(/\.00$/, '')}`;
const AFN = (v: number) => amt(v).replace(/\.00$/, '');

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const M = (v: number) => `${(v / 1e6).toFixed(2)} M`;

export default async function Biocos({ searchParams }: { searchParams: Promise<{ error?: string; ok?: string; show?: string; year?: string; form?: string }> }) {
  const { user, perms } = await pageGuard('suppliers.view');
  const sp = await searchParams;
  const loc = await locale();
  const db = await dbReady();
  const id = await biocosId();
  const [acct, st, latest, history] = await Promise.all([supplierFx(db, id), supplierStatement(db, id), rateOn(db, 'PKR'), supplierHistory(db, id)]);
  const owner = user.user_type === 'owner';
  const canPay = owner || perms.has('payments.create');
  const canOpen = (owner || perms.has('accounts.opening_balance')) && st.length === 0;
  const canUpload = owner || perms.has('imports.upload');
  const channelLabel: Record<Channel, string> = { hawala: t(loc, 'Hawala'), sarafi: t(loc, 'Sarafi (money changer)'), bank: t(loc, 'Bank'), cash: t(loc, 'Cash') };

  // Year totals (for the chart) and filters.
  const years = new Map<string, { purchases: number; payments: number; credits: number; closing: number }>();
  for (const d of [...history].reverse()) {
    const y = d.date.slice(0, 4);
    const e = years.get(y) ?? { purchases: 0, payments: 0, credits: 0, closing: 0 };
    if (d.doc_type === 'invoice') e.purchases += d.debit; else if (d.doc_type === 'receipt') e.payments += d.credit; else e.credits += d.credit;
    e.closing = d.balance;
    years.set(y, e);
  }
  const yearKeys = [...years.keys()].sort();
  const maxBar = Math.max(1, ...[...years.values()].flatMap((e) => [e.purchases, e.payments]));
  const yearSel = /^\d{4}$/.test(sp.year ?? '') && years.has(sp.year!) ? sp.year! : '';
  const show = ['purchases', 'payments', 'credits'].includes(sp.show ?? '') ? sp.show! : 'all';
  const kind = (type: string) => (type === 'invoice' ? 'purchases' : type === 'receipt' ? 'payments' : 'credits');
  const inYear = history.filter((d) => !yearSel || d.date.startsWith(yearSel));
  const counts = { purchases: 0, payments: 0, credits: 0 } as Record<string, number>;
  for (const d of inYear) counts[kind(d.doc_type)]++;
  const shown = inYear.filter((d) => show === 'all' || kind(d.doc_type) === show);
  const months: Array<{ key: string; docs: typeof history }> = [];
  for (const d of shown) {
    const key = d.date.slice(0, 7);
    if (!months.length || months[months.length - 1].key !== key) months.push({ key, docs: [] });
    months[months.length - 1].docs.push(d);
  }
  const href = (sh: string, yr: string, form = '') => {
    const q = new URLSearchParams();
    if (sh !== 'all') q.set('show', sh);
    if (yr) q.set('year', yr);
    if (form) q.set('form', form);
    const qs = q.toString();
    return `/biocos${qs ? `?${qs}` : ''}${form ? `#${form}` : ''}`;
  };
  const live = st.filter((r) => !r.memo.startsWith('Opening balance'));
  const TITLE: Record<string, string> = { invoice: t(loc, 'Purchase'), receipt: t(loc, 'Payment sent to Biocos'), credit_note: t(loc, 'Credit note'), credit_adjustment: t(loc, 'Credit adjustment') };

  return (
    <div className="bx">
      <div className="bx-head">
        <h1>{t(loc, 'Biocos account')}</h1>
        <Link className="bx-rates" href="/rates">{t(loc, 'Rates')}</Link>
      </div>
      {sp.error && <div className="alert error">{sp.error}</div>}
      {sp.ok && <div className="alert ok">{sp.ok}</div>}

      <section className="bx-balance">
        <span>{acct.owedFc >= 0 ? t(loc, 'Balance we owe') : t(loc, 'Our advance with Biocos')}</span>
        <b className="money">PKR {amt(Math.abs(acct.owedFc), false)}</b>
        <small className="money">AFN {amt(Math.abs(acct.owedBase), false)} {t(loc, 'in our books')}{acct.latestRate ? ` · 1,000 PKR = ${(acct.latestRate.rate * 1000).toFixed(2)} AFN` : ''}</small>
      </section>
      <div className="bx-actions">
        {canPay && <Link className="btn" href={href(show, yearSel, 'pay')}>{t(loc, 'Record payment')}</Link>}
        {canUpload && <Link className="btn soft" href={href(show, yearSel, 'import')}>{t(loc, 'Import statement')}</Link>}
      </div>

      {yearKeys.length > 0 && (
        <section className="bx-chart" aria-label={t(loc, 'Purchases vs paid, by year')}>
          <div className="bx-chart-head">
            <h2>{t(loc, 'Purchases vs paid, by year')}</h2>
            <span className="bx-legend"><i className="bought" />{t(loc, 'Bought')}<i className="paid" />{t(loc, 'Paid')}</span>
          </div>
          <div className="bx-bars" style={{ gridTemplateColumns: `repeat(${yearKeys.length}, minmax(0, 1fr))` }}>
            {yearKeys.map((y) => {
              const e = years.get(y)!;
              return (
                <Link key={y} href={href(show, yearSel === y ? '' : y)} className={`bx-barcol ${yearSel === y ? 'on' : ''}`} aria-label={`${y}: ${t(loc, 'Bought')} ${M(e.purchases)}, ${t(loc, 'Paid')} ${M(e.payments)}`}>
                  <i className="bought" style={{ height: `${Math.max(2, (e.purchases / maxBar) * 100)}%` }} />
                  <i className="paid" style={{ height: `${Math.max(2, (e.payments / maxBar) * 100)}%` }} />
                </Link>
              );
            })}
          </div>
          <div className="bx-barlabels" style={{ gridTemplateColumns: `repeat(${yearKeys.length}, minmax(0, 1fr))` }}>
            {yearKeys.map((y) => {
              const e = years.get(y)!;
              return <div key={y}><b>{y}</b><span className="money">{M(e.purchases)} / {M(e.payments)}</span><span className="money">{t(loc, 'Balance')} {M(e.closing)}</span></div>;
            })}
          </div>
        </section>
      )}

      {yearKeys.length > 0 && (
        <>
          <nav className="bx-tabs" aria-label={t(loc, 'Year')}>
            <Link href={href(show, '')} className={!yearSel ? 'on' : ''}>{t(loc, 'All')}</Link>
            {yearKeys.map((y) => <Link key={y} href={href(show, y)} className={yearSel === y ? 'on' : ''}>{y}</Link>)}
          </nav>
          <nav className="bx-kinds" aria-label={t(loc, 'Show')}>
            <Link href={href('all', yearSel)} className={show === 'all' ? 'on' : ''}>{t(loc, 'All')}</Link>
            <Link href={href('purchases', yearSel)} className={show === 'purchases' ? 'on' : ''}>{t(loc, 'Purchases')} {counts.purchases}</Link>
            <Link href={href('payments', yearSel)} className={show === 'payments' ? 'on' : ''}>{t(loc, 'Payments')} {counts.payments}</Link>
            <Link href={href('credits', yearSel)} className={show === 'credits' ? 'on' : ''}>{t(loc, 'Credits')} {counts.credits}</Link>
          </nav>
        </>
      )}

      {live.length > 0 && !yearSel && show === 'all' && (
        <section className="bx-month">
          <h3>{t(loc, 'Entries in this system')}</h3>
          {[...live].reverse().map((r, i) => {
            const pk = r.fcCredit - r.fcDebit;
            return (
              <div className="bx-row" key={i} style={r.status === 'reversed' ? { opacity: 0.5 } : undefined}>
                <div><b>{r.entryNo}</b><span>{r.date} · {r.memo}</span></div>
                <b className={`money ${pk < 0 ? 'minus' : ''}`}>{pk >= 0 ? '+' : '−'}{amt(Math.abs(pk), false).replace(/\.00$/, '')}</b>
              </div>
            );
          })}
        </section>
      )}

      {months.map((m) => (
        <section className="bc-month" key={m.key}>
          <h3>{t(loc, MONTHS[Number(m.key.slice(5, 7)) - 1])} {m.key.slice(0, 4)}</h3>
          {m.docs.map((d) => {
            const k = d.doc_type === 'invoice' ? 'buy' : d.doc_type === 'receipt' ? 'pay' : 'credit';
            return (
              <details key={d.id} className={`bc-card ${k}`}>
                <summary>
                  <span className={`bc-ic ${k}`} aria-hidden="true">
                    {k === 'buy'
                      ? <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"><path d="M12 3 3 8l9 5 9-5-9-5zM3 8v8l9 5 9-5V8M12 13v8" /></svg>
                      : k === 'pay'
                        ? <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M7 17 17 7M9 7h8v8" /></svg>
                        : <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M4 12a8 8 0 1 0 3-6.2M4 4v4h4" /></svg>}
                  </span>
                  <span className="bc-mid">
                    <b>{TITLE[d.doc_type] ?? d.doc_type}{d.doc_type === 'invoice' ? ` ${d.doc_no}` : ''}</b>
                    <small>{d.date.slice(8, 10)} {t(loc, MONTHS[Number(d.date.slice(5, 7)) - 1]).slice(0, 3)} · {d.doc_type === 'invoice' && d.cartons ? `${Number(d.cartons).toLocaleString('en-US')} ctn · ${Number(d.qty).toLocaleString('en-US')} pcs` : (d.particulars || d.doc_no)}</small>
                    <span className="bc-bal money">{t(loc, 'Balance')} {amt(d.balance, false)}</span>
                  </span>
                  <b className={`bc-amt money ${k}`}>{d.debit > 0 ? `+${amt(d.debit, false).replace(/\.00$/, '')}` : `−${amt(d.credit, false).replace(/\.00$/, '')}`}</b>
                </summary>
                {d.lines.length > 0 && (
                  <div className="table-wrap bc-lines">
                    <table>
                      <thead><tr><th>{t(loc, 'Product')}</th><th className="num">{t(loc, 'Qty')}</th><th className="num">{t(loc, 'Rate')}</th><th className="num">PKR</th></tr></thead>
                      <tbody>
                        {d.lines.map((l, i) => l.kind === 'note'
                          ? <tr key={i}><td colSpan={4} className="muted" style={{ fontSize: 12 }}>{l.name}</td></tr>
                          : <tr key={i}><td>{l.name}</td><td className="num">{l.cartons !== null ? `${l.cartons} ctn` : ''}{l.qty ? <div className="muted" style={{ fontSize: 12 }}>{l.qty} pcs</div> : null}</td><td className="num money">{l.rate ? amtRate(l.rate, false) : ''}</td><td className="num money">{amt(l.amount, false)}</td></tr>)}
                      </tbody>
                    </table>
                  </div>
                )}
              </details>
            );
          })}
        </section>
      ))}

      {history.length === 0 && st.length === 0 && (
        <div className="card"><p className="empty">{t(loc, 'No entries yet. Import the Biocos statement or enter the opening balance below.')}</p></div>
      )}

      <section style={{ marginTop: 24, display: 'grid', gap: 12 }}>
        {canPay && (
          <details className="card actionbox" id="pay" open={sp.form === 'pay'}>
            <summary><b>＋ {t(loc, 'Record payment to Biocos')}</b></summary>
            <form action={pay} className="form" style={{ marginTop: 14 }}>
              <div className="grid2">
                <label>{t(loc, 'Date')}<input name="date" type="date" required defaultValue={todayLocal()} /></label>
                <label>{t(loc, 'Sent by')}
                  <select name="channel" defaultValue="hawala">{CHANNELS.map((c) => <option key={c} value={c}>{channelLabel[c]}</option>)}</select>
                </label>
              </div>
              <div className="grid2">
                <label>{t(loc, 'Amount sent to Biocos (PKR)')}<input name="amount_pkr" type="number" min="0" step="0.01" inputMode="decimal" required /></label>
                <label>{t(loc, 'It cost us (AFN), without fee')}<input name="amount_afn" type="number" min="0" step="0.01" inputMode="decimal" required /></label>
              </div>
              <div className="grid3">
                <label>{t(loc, 'Fee (AFN)')}<input name="fee" type="number" min="0" step="0.01" inputMode="decimal" defaultValue="0" /></label>
                <label>{t(loc, 'Paid from')}
                  <select name="paid_from" defaultValue="cash"><option value="cash">{t(loc, 'Cash')}</option><option value="bank">{t(loc, 'Bank')}</option></select>
                </label>
                <label>{t(loc, 'Reference / slip no.')}<input name="reference" maxLength={100} /></label>
              </div>
              <label>{t(loc, 'Notes (optional)')}<input name="notes" maxLength={500} /></label>
              <p className="muted" style={{ margin: 0, fontSize: 13 }}>{t(loc, 'The system works out the rate you got and books any exchange gain or loss by itself.')}</p>
              <button className="btn" type="submit">{t(loc, 'Save payment')}</button>
            </form>
          </details>
        )}

        {canOpen && (
          <details className="card actionbox" id="opening" open={sp.form === 'opening'}>
            <summary><b>{t(loc, 'Opening balance with Biocos')}</b></summary>
            <form action={opening} className="form" style={{ marginTop: 14 }}>
              <p className="muted" style={{ margin: 0 }}>{t(loc, 'The amount on the Biocos statement on the day you start using this system. Enter it once.')}</p>
              <div className="grid3">
                <label>{t(loc, 'Date')}<input name="date" type="date" required defaultValue={todayLocal()} /></label>
                <label>{t(loc, 'Amount (PKR)')}<input name="amount_pkr" type="number" min="0" step="0.01" inputMode="decimal" required /></label>
                <label>{t(loc, 'AFN for 1,000 PKR on that day')}<input name="per1000" type="number" min="0" step="0.0001" inputMode="decimal" placeholder={latest ? String((latest.rate * 1000).toFixed(2)) : ''} /></label>
              </div>
              <div className="checks">
                <label><input type="radio" name="direction" value="owe" defaultChecked /> {t(loc, 'We owe Biocos')}</label>
                <label><input type="radio" name="direction" value="advance" /> {t(loc, 'Biocos holds our advance')}</label>
              </div>
              <label>{t(loc, 'Note (optional)')}<input name="note" maxLength={200} /></label>
              <button className="btn secondary" type="submit">{t(loc, 'Save opening balance')}</button>
            </form>
          </details>
        )}

        {canUpload && (
          <details className="card actionbox" id="import" open={sp.form === 'import'}>
            <summary><b>{t(loc, 'Import Biocos statement (history)')}</b></summary>
            <form action={uploadStatement} className="form" style={{ marginTop: 14 }} encType="multipart/form-data">
              <p className="muted" style={{ margin: 0 }}>{t(loc, 'Upload the statement file (.csv). You will see a full check before anything is saved.')}</p>
              <label>{t(loc, 'Statement file (.csv)')}<input name="file" type="file" accept=".csv,text/csv" required /></label>
              <button className="btn secondary" type="submit">{t(loc, 'Check file')}</button>
            </form>
          </details>
        )}
      </section>
    </div>
  );
}
