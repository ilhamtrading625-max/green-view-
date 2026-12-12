import { redirect } from 'next/navigation';
import { pageGuard, dbReady, currentUser, locale } from '@/lib/server/context.ts';
import { rateHistory, rateOn, setRate } from '@/lib/core/fx.ts';
import { BusinessError, todayLocal } from '@/lib/core/util.ts';
import { t } from '@/lib/i18n.ts';

export const metadata = { title: 'Exchange rates' };

async function save(form: FormData): Promise<void> {
  'use server';
  const user = await currentUser();
  try {
    if (!user) throw new BusinessError('unauthenticated', 'Please sign in.');
    const per1 = Number(form.get('rate') || 0);
    const per1000 = Number(form.get('per1000') || 0);
    const rate = per1 > 0 ? per1 : per1000 > 0 ? per1000 / 1000 : 0;
    if (!rate) throw new BusinessError('invalid_rate', 'Enter the rate: AFN for 1 PKR, or AFN for 1,000 PKR.');
    await setRate(await dbReady(), user, String(form.get('date') ?? ''), 'PKR', rate, String(form.get('source') ?? ''), String(form.get('note') ?? ''));
  } catch (e) {
    if (e instanceof BusinessError) redirect(`/rates?error=${encodeURIComponent(e.message)}`);
    throw e;
  }
  redirect(`/rates?ok=${encodeURIComponent('Rate saved.')}`);
}

export default async function Rates({ searchParams }: { searchParams: Promise<{ error?: string; ok?: string }> }) {
  const { user, perms } = await pageGuard('fx.view');
  const sp = await searchParams;
  const loc = await locale();
  const db = await dbReady();
  const [latest, history] = await Promise.all([rateOn(db, 'PKR'), rateHistory(db, 'PKR')]);
  const canSet = user.user_type === 'owner' || perms.has('fx.set');
  return (
    <>
      <h1>{t(loc, 'Exchange rates')}</h1>
      {sp.error && <div className="alert error">{sp.error}</div>}
      {sp.ok && <div className="alert ok">{sp.ok}</div>}
      <div className="tiles" style={{ marginTop: 0, marginBottom: 16 }}>
        <div className="tile">
          <span className="lbl">{t(loc, 'Latest rate')} · PKR → AFN</span>
          <span className="val money">{latest ? `1,000 PKR = ${(latest.rate * 1000).toFixed(2)} AFN` : '—'}</span>
          <span className="note">{latest ? `1 PKR = ${latest.rate} AFN · ${latest.date}` : t(loc, 'No rate entered yet.')}</span>
        </div>
      </div>
      {canSet && (
        <form action={save} className="form card">
          <h2 style={{ marginTop: 0 }}>{t(loc, "Enter today's rate")}</h2>
          <p className="muted" style={{ marginTop: -6 }}>{t(loc, 'Fill one of the two rate boxes. Use the rate your sarafi or hawala gives.')}</p>
          <div className="grid3">
            <label>{t(loc, 'Date')}<input name="date" type="date" required defaultValue={todayLocal()} /></label>
            <label>{t(loc, 'AFN for 1,000 PKR')}<input name="per1000" type="number" step="0.0001" min="0" inputMode="decimal" placeholder="250" /></label>
            <label>{t(loc, 'or AFN for 1 PKR')}<input name="rate" type="number" step="0.00000001" min="0" inputMode="decimal" placeholder="0.25" /></label>
          </div>
          <div className="grid2">
            <label>{t(loc, 'Source (optional)')}<input name="source" maxLength={60} placeholder={t(loc, 'e.g. Sarafi market Kabul')} /></label>
            <label>{t(loc, 'Note (optional)')}<input name="note" maxLength={255} /></label>
          </div>
          <button className="btn" type="submit">{t(loc, 'Save rate')}</button>
        </form>
      )}
      <h2>{t(loc, 'Rate history')}</h2>
      <div className="table-wrap">
        <table>
          <thead><tr><th>{t(loc, 'Date')}</th><th className="num">1,000 PKR</th><th className="num">1 PKR</th><th>{t(loc, 'Source')}</th><th>{t(loc, 'By')}</th></tr></thead>
          <tbody>
            {history.length === 0 && <tr><td colSpan={5} className="muted">{t(loc, 'No rate entered yet.')}</td></tr>}
            {history.map((h) => (
              <tr key={h.rate_date}><td>{String(h.rate_date).slice(0, 10)}</td><td className="num money">{(Number(h.rate) * 1000).toFixed(2)} AFN</td>
                <td className="num money">{Number(h.rate)}</td><td>{h.source ?? ''}{h.note ? <div className="muted" style={{ fontSize: 12 }}>{h.note}</div> : null}</td><td>{h.name ?? '—'}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
