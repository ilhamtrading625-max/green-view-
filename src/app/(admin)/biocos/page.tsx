import Link from 'next/link';
import { redirect } from 'next/navigation';
import { pageGuard, dbReady, currentUser, locale } from '@/lib/server/context.ts';
import { CHANNELS, paySupplier, rateOn, supplierFx, supplierOpening, supplierStatement, type Channel } from '@/lib/core/fx.ts';
import { amt, BusinessError, todayLocal } from '@/lib/core/util.ts';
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

export default async function Biocos({ searchParams }: { searchParams: Promise<{ error?: string; ok?: string; show?: string; year?: string }> }) {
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
  const TYPE: Record<string, string> = { invoice: t(loc, 'Purchase'), receipt: t(loc, 'Payment'), credit_note: t(loc, 'Credit note'), credit_adjustment: t(loc, 'Credit adjustment') };
  const unrealised = acct.owedBaseToday === null ? null : acct.owedBaseToday - acct.owedBase;
  const channelLabel: Record<Channel, string> = { hawala: t(loc, 'Hawala'), sarafi: t(loc, 'Sarafi (money changer)'), bank: t(loc, 'Bank'), cash: t(loc, 'Cash') };

  // Filters and year groups for the imported Biocos history.
  const show = ['purchases', 'payments', 'credits'].includes(sp.show ?? '') ? sp.show! : 'all';
  const keep = (type: string) => show === 'all' || (show === 'purchases' && type === 'invoice') || (show === 'payments' && type === 'receipt') || (show === 'credits' && (type === 'credit_note' || type === 'credit_adjustment'));
  const total = { purchases: 0, payments: 0, credits: 0, invoices: 0, receipts: 0 };
  const years = new Map<string, { purchases: number; payments: number; credits: number; closing: number; docs: typeof history }>();
  for (const d of [...history].reverse()) { // oldest first so the last one sets the year's closing balance
    const y = d.date.slice(0, 4);
    const e = years.get(y) ?? { purchases: 0, payments: 0, credits: 0, closing: 0, docs: [] as typeof history };
    if (d.doc_type === 'invoice') { e.purchases += d.debit; total.purchases += d.debit; total.invoices++; }
    else if (d.doc_type === 'receipt') { e.payments += d.credit; total.payments += d.credit; total.receipts++; }
    else { e.credits += d.credit; total.credits += d.credit; }
    e.closing = d.balance;
    years.set(y, e);
  }
  for (const d of history) years.get(d.date.slice(0, 4))!.docs.push(d); // newest first inside each year
  const yearList = [...years.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  const live = st.filter((r) => !r.memo.startsWith('Opening balance'));
  const yearSel = /^\d{4}$/.test(sp.year ?? '') && years.has(sp.year!) ? sp.year! : '';
  const href = (sh: string, yr: string) => {
    const q = new URLSearchParams();
    if (sh !== 'all') q.set('show', sh);
    if (yr) q.set('year', yr);
    const qs = q.toString();
    return `/biocos${qs ? `?${qs}` : ''}`;
  };
  const chip = (key: string, label: string) => <Link key={key} href={href(key, yearSel)} className={show === key ? 'on' : ''}>{label}</Link>;
  const yearChip = (yr: string, label: string) => <Link key={yr || 'all-years'} href={href(show, yr)} className={yearSel === yr ? 'on' : ''}>{label}</Link>;

  return (
    <>
      <div className="top">
        <h1 style={{ margin: 0 }}>{t(loc, 'Biocos account')}</h1>
        <Link className="btn secondary small" href="/rates">{t(loc, 'Exchange rates')}</Link>
      </div>
      {sp.error && <div className="alert error">{sp.error}</div>}
      {sp.ok && <div className="alert ok">{sp.ok}</div>}

      <div className="tiles" style={{ marginTop: 0 }}>
        <div className="tile">
          <span className="lbl">{acct.owedFc >= 0 ? t(loc, 'We owe Biocos') : t(loc, 'Our advance with Biocos')}</span>
          <span className="val money">{PKR(Math.abs(acct.owedFc))}</span>
          <span className="note">{t(loc, 'Matches the Biocos statement')}</span>
        </div>
        <div className="tile">
          <span className="lbl">{t(loc, 'In our books')} (AFN)</span>
          <span className="val money">{AFN(Math.abs(acct.owedBase))}</span>
          <span className="note">{t(loc, 'At the rates of the bills')}</span>
        </div>
        {unrealised !== null && Math.abs(unrealised) >= 0.01 && (
          <div className="tile">
            <span className="lbl">{unrealised > 0 ? t(loc, 'Rate change would cost') : t(loc, 'Rate change would save')}</span>
            <span className="val money">{AFN(Math.abs(unrealised))}</span>
            <span className="note">{t(loc, 'If paid today, not yet booked')}</span>
          </div>
        )}
      </div>

      {history.length > 0 && (
        <>
          {(() => {
            const ys = yearSel ? years.get(yearSel)! : null;
            return (
              <div className="sumbar">
                <div><span>{t(loc, 'Total purchases')}{ys ? ` · ${yearSel}` : ''}</span><b className="money">{PKR(ys ? ys.purchases : total.purchases)}</b>{!ys && <small>{total.invoices} {t(loc, 'invoices')}</small>}</div>
                <div><span>{t(loc, 'Total paid')}{ys ? ` · ${yearSel}` : ''}</span><b className="money">{PKR(ys ? ys.payments : total.payments)}</b>{!ys && <small>{total.receipts} {t(loc, 'payments')}</small>}</div>
                <div><span>{t(loc, 'Credit notes / adj.')}</span><b className="money">{PKR(ys ? ys.credits : total.credits)}</b></div>
                <div><span>{ys ? `${t(loc, 'Balance')} · ${yearSel}` : t(loc, 'Balance per statement')}</span><b className="money">{PKR(ys ? ys.closing : history[0].balance)}</b>{!ys && <small>{history[0].date}</small>}</div>
              </div>
            );
          })()}
          <nav className="s-chips" aria-label={t(loc, 'Year')} style={{ marginTop: 14, marginBottom: 8 }}>
            {yearChip('', t(loc, 'All years'))}{[...years.keys()].sort().map((y) => yearChip(y, y))}
          </nav>
          <nav className="s-chips" aria-label={t(loc, 'Show')}>
            {chip('all', t(loc, 'All'))}{chip('purchases', t(loc, 'Purchases'))}{chip('payments', t(loc, 'Payments'))}{chip('credits', t(loc, 'Credit notes / adj.'))}
          </nav>
        </>
      )}

      {live.length > 0 && (
        <section style={{ marginBottom: 18 }}>
          <h2>{t(loc, 'Entries in this system')}</h2>
          <div className="list">
            {[...live].reverse().map((r, i) => {
              const pk = r.fcCredit - r.fcDebit;
              return (
                <div className="item" key={i} style={r.status === 'reversed' ? { opacity: 0.5 } : undefined}>
                  <span className="hist-date">{r.date}</span>
                  <span className="hist-main"><b>{r.entryNo}</b><span className="muted">{r.memo}</span></span>
                  <span className="hist-amt money">{pk >= 0 ? '+' : '−'}{amt(Math.abs(pk), false)}<span className="muted">{amt(r.balanceFc, false)}</span></span>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {yearList.filter(([y]) => !yearSel || y === yearSel).map(([y, e]) => {
        const docs = e.docs.filter((d) => keep(d.doc_type));
        if (!docs.length) return null;
        return (
          <section key={y} className="yearblock">
            <div className="yearhead">
              <b>{y}</b>
              <span>{t(loc, 'Purchases')} <b className="money">{amt(e.purchases, false)}</b></span>
              <span>{t(loc, 'Paid')} <b className="money">{amt(e.payments, false)}</b></span>
              {e.credits > 0 && <span>{t(loc, 'Credits')} <b className="money">{amt(e.credits, false)}</b></span>}
              <span>{t(loc, 'Balance')} <b className="money">{amt(e.closing, false)}</b></span>
            </div>
            <div className="list">
              {docs.map((d) => (
                <details key={d.id} className={`hist t-${d.doc_type}`}>
                  <summary>
                    <span className="hist-date">{d.date}</span>
                    <span className="hist-main"><b>{TYPE[d.doc_type] ?? d.doc_type} · {d.doc_no}</b><span className="muted">{d.doc_type === 'invoice' && d.cartons ? `${d.cartons} ctn · ${d.qty} pcs · ` : ''}{d.particulars}</span></span>
                    <span className="hist-amt money">{d.debit > 0 ? `+${amt(d.debit, false)}` : `−${amt(d.credit, false)}`}<span className="muted">{t(loc, 'Balance')} {amt(d.balance, false)}</span></span>
                  </summary>
                  {d.lines.length > 0 && (
                    <div className="table-wrap" style={{ margin: '4px 0 12px' }}>
                      <table>
                        <thead><tr><th>{t(loc, 'Product')}</th><th className="num">{t(loc, 'Qty')}</th><th className="num">{t(loc, 'Rate')}</th><th className="num">PKR</th></tr></thead>
                        <tbody>
                          {d.lines.map((l, i) => l.kind === 'note'
                            ? <tr key={i}><td colSpan={4} className="muted" style={{ fontSize: 12 }}>{l.name}</td></tr>
                            : <tr key={i}><td>{l.name}</td><td className="num">{l.cartons !== null ? `${l.cartons} ctn` : ''}{l.qty ? <div className="muted" style={{ fontSize: 12 }}>{l.qty} pcs</div> : null}</td><td className="num money">{l.rate ? amt(l.rate, false) : ''}</td><td className="num money">{amt(l.amount, false)}</td></tr>)}
                        </tbody>
                      </table>
                    </div>
                  )}
                </details>
              ))}
            </div>
          </section>
        );
      })}

      {history.length === 0 && st.length === 0 && (
        <div className="card"><p className="empty">{t(loc, 'No entries yet. Import the Biocos statement or enter the opening balance below.')}</p></div>
      )}

      <section style={{ marginTop: 24, display: 'grid', gap: 12 }}>
        {canPay && (
          <details className="card actionbox">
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
          <details className="card actionbox">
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
          <details className="card actionbox">
            <summary><b>{t(loc, 'Import Biocos statement (history)')}</b></summary>
            <form action={uploadStatement} className="form" style={{ marginTop: 14 }} encType="multipart/form-data">
              <p className="muted" style={{ margin: 0 }}>{t(loc, 'Upload the statement file (.csv). You will see a full check before anything is saved.')}</p>
              <label>{t(loc, 'Statement file (.csv)')}<input name="file" type="file" accept=".csv,text/csv" required /></label>
              <button className="btn secondary" type="submit">{t(loc, 'Check file')}</button>
            </form>
          </details>
        )}
      </section>
    </>
  );
}
