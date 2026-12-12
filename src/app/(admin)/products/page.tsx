import Link from 'next/link';
import { pageGuard, dbReady, locale } from '@/lib/server/context.ts';
import { listCategories, listProducts } from '@/lib/core/products.ts';
import { amt } from '@/lib/core/util.ts';
import { t } from '@/lib/i18n.ts';
import { addCategory, fetchPicturesFromBiocos } from './actions.ts';
import { FetchPicturesButton } from './fetch-pictures-button.tsx';

export const metadata = { title: 'Products' };

export default async function ProductsPage({ searchParams }: { searchParams: Promise<{ q?: string; cat?: string; status?: string; error?: string; ok?: string }> }) {
  const { user, perms } = await pageGuard('products.view');
  const sp = await searchParams;
  const loc = await locale();
  const db = await dbReady();
  const owner = user.user_type === 'owner';
  const canCreate = owner || perms.has('products.create');
  const canEdit = owner || perms.has('products.edit');
  const [rows, cats] = await Promise.all([
    listProducts(db, user, { q: sp.q, categoryId: Number(sp.cat) || undefined, status: sp.status ?? 'active' }),
    listCategories(db),
  ]);
  const missingPics = rows.filter((r) => !r.image_id).length;
  const missingText = rows.filter((r) => !r.has_text).length;
  const seeCost = rows.some((r) => r.purchase_price !== null) || owner || perms.has('products.view_cost');

  return (
    <>
      <div className="top">
        <h1 style={{ margin: 0 }}>{t(loc, 'Products')} <span className="muted" style={{ fontSize: 15, fontWeight: 600 }}>({rows.length})</span></h1>
        <span style={{ display: 'flex', gap: 8 }}>
          {canCreate && <Link className="btn secondary" href="/products/opening-stock">{t(loc, 'Opening stock')}</Link>}
          {canCreate && <Link className="btn" href="/products/new">+ {t(loc, 'Add product')}</Link>}
        </span>
      </div>
      {sp.error && <div className="alert error">{sp.error}</div>}
      {canEdit && (missingPics > 0 || missingText > 0) && (
        <form action={fetchPicturesFromBiocos} className="card" style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', padding: '12px 14px' }}>
          <span style={{ flex: 1, minWidth: 180, fontSize: 14 }}>📷 {missingPics} {t(loc, 'without picture')} · 📝 {missingText} {t(loc, 'without description')}. {t(loc, 'Bring them from the official Biocos website.')}</span>
          <FetchPicturesButton label={t(loc, 'Fetch from Biocos')} busy={t(loc, 'Fetching pictures… (about a minute)')} />
        </form>
      )}
      {sp.ok && <div className="alert ok">{sp.ok}</div>}

      <form method="get" className="filters">
        <input name="q" defaultValue={sp.q ?? ''} placeholder={t(loc, 'Search name, code or barcode')} aria-label={t(loc, 'Search')} />
        <select name="cat" defaultValue={sp.cat ?? ''} aria-label={t(loc, 'Category')}>
          <option value="">{t(loc, 'All categories')}</option>
          {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <select name="status" defaultValue={sp.status ?? 'active'} aria-label={t(loc, 'Status')}>
          <option value="active">{t(loc, 'Active')}</option>
          <option value="inactive">{t(loc, 'Inactive')}</option>
          <option value="all">{t(loc, 'All')}</option>
        </select>
        <button className="btn" type="submit">{t(loc, 'Search')}</button>
      </form>

      {rows.length === 0 && (
        <div className="card" style={{ textAlign: 'center' }}>
          <p style={{ margin: '0 0 12px' }}>{sp.q ? t(loc, 'No products match your search.') : t(loc, 'No products yet. Add your first Biocos product.')}</p>
          {canCreate && !sp.q && <Link className="btn" href="/products/new">+ {t(loc, 'Add product')}</Link>}
        </div>
      )}

      <div className="plist">
        {rows.map((p) => (
          <Link key={p.id} href={`/products/${p.id}`} className="pitem">
            {p.image_id ? <img src={`/media/product/${p.image_id}`} alt="" /> : <span className="noimg" aria-hidden="true">{p.name.slice(0, 1)}</span>}
            <span className="pmain">
              <b>{p.name}</b>
              <span className="muted">{p.sku}{p.category ? ` · ${p.category}` : ''}{p.status !== 'active' ? ` · ${t(loc, 'Inactive')}` : ''}</span>
              <span className="pprices">
                <span>{t(loc, 'Retail')} <b className="money">{amt(p.retail_price).replace(/\.00$/, '')}</b></span>
                <span>{t(loc, 'Distributor')} <b className="money">{amt(p.distributor_price).replace(/\.00$/, '')}</b></span>
                {seeCost && p.purchase_price !== null && <span>{t(loc, 'Cost')} <b className="money">{amt(p.purchase_price).replace(/\.00$/, '')}</b></span>}
              </span>
            </span>
            <span className={`stockbadge ${p.min_stock > 0 && p.stock < p.min_stock ? 'low' : ''}`}>{p.stock} {p.unit}</span>
          </Link>
        ))}
      </div>

      {canCreate && (
        <section className="card" style={{ marginTop: 24 }}>
          <h2 style={{ marginTop: 0 }}>{t(loc, 'Categories')}</h2>
          <p className="muted" style={{ marginTop: 0 }}>{cats.length ? cats.map((c) => `${c.name} (${c.products})`).join(' · ') : t(loc, 'No categories yet.')}</p>
          <form action={addCategory} className="filters">
            <input name="name" placeholder={t(loc, 'New category, e.g. Face Care')} required aria-label={t(loc, 'New category')} />
            <button className="btn secondary" type="submit">{t(loc, 'Add category')}</button>
          </form>
        </section>
      )}
    </>
  );
}
