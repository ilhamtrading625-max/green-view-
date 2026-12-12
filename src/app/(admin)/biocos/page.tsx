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

export default async function Biocos({ searchParams }: { searchParams: Promise<{ error?: string; ok?: string }> }) {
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
  const TYPE: Record<string, string> = { invoice: t(loc, 'Invoice'), receipt: t(loc, 'Payment'), credit_note: t(loc, 'Credit note'), credit_adjustment: t(loc, 'Credit adjustment') };
  const unrealised = acct.owedBaseToday === null ? null : acct.owedBaseToday - acct.owedBase;
  const channelLabel: Record<Channel, string> = { hawala: t(loc, 'Hawala'), sarafi: t(loc, 'Sarafi (money changer)'), bank: t(loc, 'Bank'), cash: t(loc, 'Cash') };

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
        <div className="tile">
          <span className="lbl">{t(loc, "At today's rate")}</span>
          <span className="val money">{acct.owedBaseToday === null ? '—' : AFN(Math.abs(acct.owedBaseToday))}</span>
          <span className="note">{latest ? `1,000 PKR = ${(latest.rate * 1000).toFixed(2)} AFN (${latest.date})` : t(loc, 'No rate entered yet.')}</span>
        </div>
        {unrealised !== null && unrealised !== 0 && (
          <div className="tile">
            <span className={`ic ${unrealised > 0 ? 'red' : ''}`} aria-hidden="true">{unrealised > 0 ? '▲' : '▼'}</span>
            <span className="lbl">{unrealised > 0 ? t(loc, 'Rate change would cost') : t(loc, 'Rate change would save')}</span>
            <span className="val money">{AFN(Math.abs(unrealised))}</span>
            <span className="note">{t(loc, 'If paid today, not yet booked')}</span>
          </div>
        )}
      </div>

      {canPay && (
        <form action={pay} className="form card" style={{ marginTop: 20 }}>
          <h2 style={{ marginTop: 0 }}>{t(loc, 'Record payment to Biocos')}</h2>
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
      )}

      {canOpen && (
        <form action={opening} className="form card" style={{ marginTop: 16 }}>
          <h2 style={{ marginTop: 0 }}>{t(loc, 'Opening balance with Biocos')}</h2>
          <p className="muted" style={{ marginTop: -6 }}>{t(loc, 'The amount on the Biocos statement on the day you start using this system. Enter it once.')}</p>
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
      )}

      {canUpload && (
        <form action={uploadStatement} className="form card" style={{ marginTop: 16 }} encType="multipart/form-data">
          <h2 style={{ marginTop: 0 }}>{t(loc, 'Import Biocos statement (history)')}</h2>
          <p className="muted" style={{ marginTop: -6 }}>{t(loc, 'Upload the statement file (.csv). You will see a full check before anything is saved.')}</p>
          <label>{t(loc, 'Statement file (.csv)')}<input name="file" type="file" accept=".csv,text/csv" required /></label>
          <button className="btn secondary" type="submit">{t(loc, 'Check file')}</button>
        </form>
      )}

      <h2>{t(loc, 'Statement')}</h2>
      <div className="table-wrap">
        <table>
          <thead><tr><th>{t(loc, 'Date')}</th><th>{t(loc, 'Details')}</th><th className="num">PKR</th><th className="num">{t(loc, 'Rate')}</th><th className="num">AFN</th><th className="num">{t(loc, 'Balance')} PKR</th></tr></thead>
          <tbody>
            {st.length === 0 && <tr><td colSpan={6} className="muted">{t(loc, 'No entries yet.')}</td></tr>}
            {st.map((r, i) => {
              const pk = r.fcCredit - r.fcDebit;
              const af = r.baseCredit - r.baseDebit;
              return (
                <tr key={i} style={r.status === 'reversed' ? { opacity: 0.55 } : undefined}>
                  <td>{r.date}<div className="muted" style={{ fontSize: 12 }}>{r.entryNo}</div></td>
                  <td style={{ maxWidth: 320 }}>{r.memo}</td>
                  <td className="num money">{pk >= 0 ? '+' : '−'}{amt(Math.abs(pk), false).replace(/\.00$/, '')}</td>
                  <td className="num money">{r.rate !== null ? (r.rate * 1000).toFixed(2) : ''}</td>
                  <td className="num money">{af >= 0 ? '+' : '−'}{amt(Math.abs(af), false).replace(/\.00$/, '')}</td>
                  <td className="num money"><b>{amt(r.balanceFc, false).replace(/\.00$/, '')}</b></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="muted" style={{ fontSize: 12 }}>{t(loc, '+ adds to what we owe (bills), − reduces it (payments). Rate is AFN per 1,000 PKR.')}</p>

      {history.length > 0 && (
        <section>
          <h2>{t(loc, 'History from Biocos statement')} ({history.length})</h2>
          <p className="muted" style={{ marginTop: -6 }}>{t(loc, 'As printed by Biocos, in PKR. Tap a row to see the products.')}</p>
          <div className="list">
            {history.map((d) => (
              <details key={d.id} className="hist">
                <summary>
                  <span className="hist-date">{d.date}</span>
                  <span className="hist-main"><b>{TYPE[d.doc_type] ?? d.doc_type}</b> · {d.doc_no}<span className="muted">{d.particulars}</span></span>
                  <span className="hist-amt money">{d.debit > 0 ? `+${amt(d.debit, false)}` : `−${amt(d.credit, false)}`}<span className="muted">{amt(d.balance, false)}</span></span>
                </summary>
                {d.lines.length > 0 && (
                  <div className="table-wrap" style={{ margin: '8px 0 12px' }}>
                    <table>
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
      )}
    </>
  );
}
