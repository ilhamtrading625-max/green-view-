import Link from 'next/link';
import { pageGuard, locale } from '@/lib/server/context.ts';
import { t } from '@/lib/i18n.ts';
import { uploadOpeningStock } from './actions.ts';

export const metadata = { title: 'Opening stock' };

export default async function OpeningStock({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  await pageGuard('imports.upload');
  const sp = await searchParams;
  const loc = await locale();
  return (
    <>
      <div className="top">
        <h1 style={{ margin: 0 }}>{t(loc, 'Opening stock')}</h1>
        <Link className="btn secondary small" href="/products">← {t(loc, 'Products')}</Link>
      </div>
      {sp.error && <div className="alert error">{sp.error}</div>}
      <form action={uploadOpeningStock} className="form card" encType="multipart/form-data">
        <p className="muted" style={{ margin: 0 }}>{t(loc, 'Upload the counted stock list (.csv) with purchase cost and sale price. You will see a full check before anything is saved.')}</p>
        <label>{t(loc, 'Date of the stock count')}<input name="date" type="date" required defaultValue="2026-11-19" /></label>
        <label>{t(loc, 'Stock file (.csv)')}<input name="file" type="file" accept=".csv,text/csv" required /></label>
        <button className="btn" type="submit">{t(loc, 'Check file')}</button>
      </form>
    </>
  );
}
