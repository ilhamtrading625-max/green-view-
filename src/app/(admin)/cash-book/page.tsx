import Link from 'next/link';
import { pageGuard, locale } from '@/lib/server/context.ts';
import { t } from '@/lib/i18n.ts';
import { uploadCashBook } from './actions.ts';

export const metadata = { title: 'Import cash book' };

export default async function CashBookUpload({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  await pageGuard('imports.upload');
  const sp = await searchParams;
  const loc = await locale();
  return (
    <>
      <div className="top">
        <h1 style={{ margin: 0 }}>{t(loc, 'Import cash book')}</h1>
        <Link className="btn secondary small" href="/dashboard/cash">← {t(loc, 'Cash and bank')}</Link>
      </div>
      {sp.error && <div className="alert error">{sp.error}</div>}
      <form action={uploadCashBook} className="form card" encType="multipart/form-data">
        <p className="muted" style={{ margin: 0 }}>{t(loc, 'Upload the cash book file (.csv): the opening cash balance and the cash received and paid after it. You will see a full check before anything is saved.')}</p>
        <label>{t(loc, 'File (.csv)')}<input name="file" type="file" accept=".csv,text/csv" required /></label>
        <button className="btn" type="submit">{t(loc, 'Check file')}</button>
      </form>
    </>
  );
}
