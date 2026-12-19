import Link from 'next/link';
import type { Metadata } from 'next';
import { dbReady, locale } from '@/lib/server/context.ts';
import { t } from '@/lib/i18n.ts';
import { publicCategories, publicProducts } from '@/lib/core/products.ts';
import { company } from './site-data.ts';
import { ProductCard } from './product-card.tsx';

export const metadata: Metadata = {
  title: { absolute: 'Green View Trading Ltd · Biocos Cosmetics distributor in Afghanistan' },
  description: 'Green View Trading Ltd is an authorised distributor of Biocos Cosmetics in Afghanistan. Browse the product catalogue and contact us on WhatsApp.',
};

export default async function Home({ searchParams }: { searchParams: Promise<{ c?: string; q?: string }> }) {
  const sp = await searchParams;
  const c = await company();
  const loc = await locale();
  const db = await dbReady();
  const cats = await publicCategories(db);
  const cat = sp.c && cats.includes(sp.c) ? sp.c : undefined;
  const q = sp.q?.trim().slice(0, 100) || undefined;
  const products = await publicProducts(db, { category: cat, q });
  const link = (k?: string) => {
    const qs = new URLSearchParams();
    if (q) qs.set('q', q);
    if (k) qs.set('c', k);
    const s = qs.toString();
    return `/${s ? `?${s}` : ''}#products`;
  };
  return (
    <>
      <section className="s-hero">
        <div className="s-hero-in">
          <div className="s-hcard">
            <div className="s-htext">
              <h1>{t(loc, c.tagline)}</h1>
              <span className="s-hsub">{t(loc, 'in Afghanistan')}</span>
              <p>{t(loc, 'Genuine Biocos cosmetics for shops, retailers and distributors across Afghanistan.')}</p>
            </div>
            <div className="s-hlogos">
              <img src="/logo-v2.png" alt="Green View Trading Ltd" width={72} height={72} className="s-hlogo-gv" />
              <img src="/biocos-logo.png" alt="Biocos Cosmetics" width={96} height={45} className="s-hlogo-bc" />
            </div>
          </div>
        </div>
      </section>

      <section className="s-sec" id="products">
        <div className="s-sec-head">
          <h2>{t(loc, 'Our products')}</h2>
          <span className="s-count">{products.length}</span>
        </div>
        <form method="get" action="/#products" className="s-search" role="search">
          {cat && <input type="hidden" name="c" value={cat} />}
          <input name="q" defaultValue={q ?? ''} placeholder={t(loc, 'Search products')} aria-label={t(loc, 'Search products')} />
          <button className="s-btn" type="submit">{t(loc, 'Search')}</button>
        </form>
        {cats.length > 0 && (
          <nav className="s-chips s-chips-scroll" aria-label={t(loc, 'Categories')}>
            <Link href={link()} className={!cat ? 'on' : ''}>{t(loc, 'All')}</Link>
            {cats.map((k) => <Link key={k} href={link(k)} className={cat === k ? 'on' : ''}>{t(loc, k)}</Link>)}
          </nav>
        )}
        {products.length === 0
          ? <p className="s-empty">{q || cat ? t(loc, 'No products found. Try another search.') : t(loc, 'Our product catalogue is being prepared. Please contact us for the current product list.')}</p>
          : <div className="pgrid">{products.map((p) => <ProductCard key={p.slug} p={p} loc={loc} />)}</div>}
      </section>

      <section className="s-sec">
        <div className="s-points">
          <div><b>{t(loc, 'Authorised distributor')}</b><p>{t(loc, 'We buy directly from Biocos and supply genuine stock.')}</p></div>
          <div><b>{t(loc, 'Fresh stock')}</b><p>{t(loc, 'Every batch is recorded with its expiry date, and the earliest-expiring stock is sent out first.')}</p></div>
          <div><b>{t(loc, 'Across Afghanistan')}</b><p>{t(loc, 'We supply through our provincial distributors and directly to retailers.')}</p></div>
        </div>
      </section>

      <section className="s-sec">
        <div className="s-cta">
          <div>
            <h2>{t(loc, 'Want to sell Biocos in your area?')}</h2>
            <p>{t(loc, 'Shops and distributors can contact us for prices and supply.')}</p>
          </div>
          <Link href="/contact" className="s-btn">{t(loc, 'Send an inquiry')}</Link>
        </div>
      </section>
    </>
  );
}
