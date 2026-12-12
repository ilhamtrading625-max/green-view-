import Link from 'next/link';
import { pageGuard, locale } from '@/lib/server/context.ts';
import { t } from '@/lib/i18n.ts';
import { uploadReceivables } from '../actions.ts';

export const metadata = { title: 'Customer opening balances' };

export default async function ReceivablesUpload({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  await pageGuard('imports.upload');
  const sp = await searchParams;
  const loc = await locale();
  return (
    <>
      <div className="top">
        <h1 style={{ margin: 0 }}>{t(loc, 'Opening balances')}</h1>
        <Link className="btn secondary small" href="/customers">← {t(loc, 'Customers')}</Link>
      </div>
      {sp.error && <div className="alert error">{sp.error}</div>}
      <form action={uploadReceivables} className="form card" encType="multipart/form-data">
        <p className="muted" style={{ margin: 0 }}>{t(loc, 'Upload the list of customers who owe us money (.csv). Customers are created and each balance is booked. You will see a full check before anything is saved.')}</p>
        <label>{t(loc, 'Balances as on')}<input name="date" type="date" required defaultValue="2026-11-19" /></label>
        <label>{t(loc, 'File (.csv)')}<input name="file" type="file" accept=".csv,text/csv" required /></label>
        <button className="btn" type="submit">{t(loc, 'Check file')}</button>
      </form>
    </>
  );
}
