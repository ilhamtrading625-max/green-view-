import Link from 'next/link';
import { notFound } from 'next/navigation';
import { pageGuard, dbReady, locale } from '@/lib/server/context.ts';
import { openingStockSummary } from '@/lib/core/opening-stock.ts';
import { rateOn } from '@/lib/core/fx.ts';
import { amt, amtRate } from '@/lib/core/util.ts';
import { t } from '@/lib/i18n.ts';
import { confirmOpeningStock } from '../actions.ts';

export const metadata = { title: 'Check opening stock' };
const N = (v: number) => v.toLocaleString('en-US');

export default async function OpeningStockPreview({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const { user, perms } = await pageGuard('imports.view');
  const id = Number((await params).id);
  const sp = await searchParams;
  const loc = await locale();
  const db = await dbReady();
  const s = await openingStockSummary(db, id);
  if (!s) notFound();
  const latest = await rateOn(db, 'PKR', s.date);
  const per1000 = latest ? latest.rate * 1000 : 0;
  const canPost = (user.user_type === 'owner' || perms.has('imports.post')) && s.status === 'validated' && !s.alreadyPosted;
  const newOnes = s.rows.filter((r) => !r.exists).length;
  const totalSale = s.rows.reduce((a, r) => a + r.qty * r.saleAfn, 0);

  return (
    <>
      <div className="top">
        <h1 style={{ margin: 0 }}>{t(loc, 'Check opening stock')}</h1>
        <Link className="btn secondary small" href="/products">← {t(loc, 'Products')}</Link>
      </div>
      {sp.error && <div className="alert error">{sp.error}</div>}
      {s.status === 'posted' && <div className="alert ok">{t(loc, 'This stock list has already been saved.')}</div>}
      {s.alreadyPosted && s.status !== 'posted' && <div className="alert error">{t(loc, 'Opening stock has already been saved once. Use a stock count to correct it.')}</div>}
      {s.errors.length > 0 && (
        <div className="alert error">
          <b>{t(loc, 'Nothing was saved. Please fix these problems and upload again:')}</b>
          <ul style={{ margin: '8px 0 0', paddingInlineStart: 18 }}>{s.errors.slice(0, 50).map((e, i) => <li key={i}>{e}</li>)}</ul>
        </div>
      )}

      <div className="tiles" style={{ marginTop: 0 }}>
        <div className="tile"><span className="lbl">{t(loc, 'Count date')}</span><span className="val" style={{ fontSize: 18 }}>{s.date}</span><span className="note">{s.fileName}</span></div>
        <div className="tile"><span className="lbl">{t(loc, 'Products')}</span><span className="val">{s.rows.length}</span><span className="note">{N(s.totalQty)} {t(loc, 'pcs')}{newOnes ? ` · ${newOnes} ${t(loc, 'new')}` : ''}</span></div>
        <div className="tile"><span className="lbl">{t(loc, 'Cost')} (PKR)</span><span className="val money">{amt(s.totalPkr, false)}</span>
          {per1000 > 0 && <span className="note money">≈ AFN {amt(s.totalPkr * per1000 / 1000, false)}</span>}</div>
        <div className="tile"><span className="lbl">{t(loc, 'At sale price')} (AFN)</span><span className="val money">{amt(totalSale, false)}</span></div>
      </div>

      <div className="table-wrap">
        <table>
          <thead><tr><th>#</th><th>{t(loc, 'Product')}</th><th className="num">{t(loc, 'Qty')}</th><th className="num">{t(loc, 'Cost')} PKR</th><th className="num">{t(loc, 'Sale')} AFN</th></tr></thead>
          <tbody>
            {s.rows.map((r) => (
              <tr key={r.line} style={r.qty === 0 ? { opacity: 0.55 } : undefined}>
                <td className="muted">{r.code}</td>
                <td>{r.product}{!r.exists && <span className="chip" style={{ marginInlineStart: 6 }}>{t(loc, 'new')}</span>}
                  {r.stockName && r.stockName.toUpperCase() !== r.product && <div className="muted" style={{ fontSize: 12 }}>{r.stockName}</div>}</td>
                <td className="num">{N(r.qty)}{r.pcs && r.qty ? <div className="muted" style={{ fontSize: 12 }}>{(r.qty / r.pcs).toFixed(1)} ctn</div> : null}</td>
                <td className="num money">{amtRate(r.costPkr, false)}</td>
                <td className="num money">{amtRate(r.saleAfn, false)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {canPost && (
        <form action={confirmOpeningStock} className="form card" style={{ marginTop: 20 }}>
          <h2 style={{ marginTop: 0 }}>{t(loc, 'Save opening stock')}</h2>
          <input type="hidden" name="batch" value={s.id} />
          <p style={{ margin: 0 }}>{t(loc, 'Stock goes into the Main Warehouse. Purchase cost is converted to AFN at this rate; sale prices are set on each product.')}</p>
          <label>{t(loc, 'AFN for 1,000 PKR')}
            <input name="per1000" type="number" step="0.0001" min="0" inputMode="decimal" required defaultValue={per1000 ? per1000.toFixed(2) : ''} />
          </label>
          <button className="btn" type="submit">{t(loc, 'Save stock now')}</button>
        </form>
      )}
    </>
  );
}
