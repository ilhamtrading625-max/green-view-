import Link from 'next/link';
import { PictureButton } from './picture-button.tsx';
import { notFound } from 'next/navigation';
import { pageGuard, dbReady, locale } from '@/lib/server/context.ts';
import { barcodeSvg, getProduct, isValidEan13, listCategories, priceHistory } from '@/lib/core/products.ts';
import { amt } from '@/lib/core/util.ts';
import { t } from '@/lib/i18n.ts';
import { editProduct, toggleProduct } from '../actions.ts';
import { ProductForm } from '../product-form.tsx';

export const metadata = { title: 'Product' };

export default async function ProductPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string; ok?: string }> }) {
  const { user, perms } = await pageGuard('products.view');
  const id = Number((await params).id);
  const sp = await searchParams;
  const loc = await locale();
  const db = await dbReady();
  const p = await getProduct(db, user, id);
  if (!p) notFound();
  const extra = await db.one<{ description: string | null; track_expiry: number }>('SELECT description, track_expiry FROM products WHERE id = ?', [id]);
  const owner = user.user_type === 'owner';
  const canEdit = owner || perms.has('products.edit');
  const [cats, history] = await Promise.all([listCategories(db), priceHistory(db, user, id)]);
  const svg = p.barcode && isValidEan13(p.barcode) ? barcodeSvg(p.barcode, p.name) : null;

  return (
    <>
      <div className="top">
        <h1 style={{ margin: 0 }}>{p.name}</h1>
        <Link href="/products" className="btn secondary small">← {t(loc, 'Products')}</Link>
      </div>
      {sp.error && <div className="alert error">{sp.error}</div>}
      {sp.ok && <div className="alert ok">{sp.ok}</div>}

      <div className="pdetail">
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'center' }}>
          {p.image_id ? <img src={`/media/product/${p.image_id}`} alt={p.name} style={{ width: '100%', maxWidth: 280, aspectRatio: '1', objectFit: 'contain', borderRadius: 14, background: '#faf9f5' }} />
            : <div className="noimg big" aria-hidden="true">{p.name.slice(0, 1)}</div>}
          {canEdit && <PictureButton productId={p.id} hasPicture={!!p.image_id} labels={{ add: t(loc, 'Add picture'), change: t(loc, 'Change picture'), saving: t(loc, 'Saving picture…'), failed: t(loc, 'The picture could not be saved. Try again.') }} />}
          <div style={{ textAlign: 'center' }}>
            <div className="muted">{p.sku}</div>
            <div style={{ fontSize: 22, fontWeight: 800 }}>{p.stock} {p.unit}</div>
            <div className="muted" style={{ fontSize: 13 }}>{t(loc, 'in stock')}</div>
          </div>
          {svg && (
            <>
              <div className="barcode" dangerouslySetInnerHTML={{ __html: svg }} />
              {(owner || perms.has('products.print')) && <a className="btn secondary small" href={`/products/${p.id}/label`} target="_blank" rel="noopener">{t(loc, 'Print barcode labels')}</a>}
            </>
          )}
          {!svg && p.barcode && <div className="muted">{t(loc, 'Barcode')}: {p.barcode}</div>}
          {canEdit && (
            <form action={toggleProduct}>
              <input type="hidden" name="id" value={p.id} />
              <input type="hidden" name="status" value={p.status === 'active' ? 'inactive' : 'active'} />
              <button className={`btn small ${p.status === 'active' ? 'secondary' : ''}`} type="submit">{p.status === 'active' ? t(loc, 'Deactivate product') : t(loc, 'Activate product')}</button>
            </form>
          )}
        </div>

        <div>
          {canEdit ? (
            <ProductForm p={{ ...p, description: extra?.description, track_expiry: Number(extra?.track_expiry ?? 1) }} cats={cats} loc={loc} action={editProduct}
              submitLabel={t(loc, 'Save changes')} canCost={owner || perms.has('products.view_cost')} canPrice={owner || perms.has('products.change_price')} />
          ) : (
            <div className="card"><p>{t(loc, 'Retail')}: {amt(p.retail_price)} · {t(loc, 'Distributor')}: {amt(p.distributor_price)}</p></div>
          )}
          {history.length > 0 && (
            <section style={{ marginTop: 16 }}>
              <h2>{t(loc, 'Price history')}</h2>
              <div className="table-wrap">
                <table>
                  <thead><tr><th>{t(loc, 'Date')}</th><th>{t(loc, 'Price')}</th><th className="num">{t(loc, 'Old')}</th><th className="num">{t(loc, 'New')}</th><th>{t(loc, 'By')}</th></tr></thead>
                  <tbody>
                    {history.map((h, i) => (
                      <tr key={i}><td>{String(h.effective_from).slice(0, 10)}</td><td>{t(loc, h.price_type)}{h.reason ? <div className="muted" style={{ fontSize: 12 }}>{h.reason}</div> : null}</td>
                        <td className="num money">{amt(h.old_price)}</td><td className="num money">{amt(h.new_price)}</td><td>{h.name ?? '—'}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      </div>
    </>
  );
}
