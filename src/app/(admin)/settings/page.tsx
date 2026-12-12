import { redirect } from 'next/navigation';
import { pageGuard, dbReady, currentUser, locale } from '@/lib/server/context.ts';
import { EDITABLE_SETTINGS, getSettings, updateSettings } from '@/lib/core/settings.ts';
import { BusinessError } from '@/lib/core/util.ts';
import { t } from '@/lib/i18n.ts';

export const metadata = { title: 'Settings' };

async function save(form: FormData): Promise<void> {
  'use server';
  const user = await currentUser();
  try {
    if (!user) throw new BusinessError('unauthenticated', 'Please sign in.');
    const values: Record<string, string> = {};
    for (const k of Object.keys(EDITABLE_SETTINGS)) values[k] = String(form.get(k) ?? '');
    await updateSettings(await dbReady(), user, values);
  } catch (e) {
    if (e instanceof BusinessError) redirect(`/settings?error=${encodeURIComponent(e.message)}`);
    throw e;
  }
  redirect(`/settings?ok=${encodeURIComponent('Settings saved. The website shows the new details now.')}`);
}

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ error?: string; ok?: string }> }) {
  await pageGuard('settings.edit');
  const sp = await searchParams;
  const loc = await locale();
  const s = await getSettings(await dbReady());
  return (
    <>
      <h1>{t(loc, 'Settings')}</h1>
      {sp.error && <div className="alert error">{sp.error}</div>}
      {sp.ok && <div className="alert ok">{sp.ok}</div>}
      <form action={save} className="form card">
        <h2 style={{ marginTop: 0 }}>{t(loc, 'Company details')}</h2>
        <p className="muted" style={{ marginTop: -6 }}>{t(loc, 'Shown on the website, invoices and statements.')}</p>
        {Object.entries(EDITABLE_SETTINGS).map(([k, def]) => (
          <label key={k}>{t(loc, def.label)}
            {k === 'website_about' || k === 'company_address'
              ? <textarea name={k} rows={k === 'website_about' ? 6 : 2} maxLength={def.max} defaultValue={s[k] ?? ''} />
              : <input name={k} maxLength={def.max} defaultValue={s[k] ?? ''} inputMode={def.kind === 'phone' || def.kind === 'int' ? 'numeric' : undefined}
                  type={def.kind === 'email' ? 'email' : 'text'} placeholder={def.kind === 'phone' ? '070 123 4567' : undefined} />}
          </label>
        ))}
        <button className="btn" type="submit">{t(loc, 'Save')}</button>
      </form>
    </>
  );
}
