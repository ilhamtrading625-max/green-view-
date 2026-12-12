import Link from 'next/link';
import type { Metadata } from 'next';
import { dbReady, locale } from '@/lib/server/context.ts';
import { t } from '@/lib/i18n.ts';
import { publicProducts } from '@/lib/core/products.ts';
import { company, waLink } from './site-data.ts';
import { ProductCard } from './product-card.tsx';

export const metadata: Metadata = {
  title: { absolute: 'Green View Trading Ltd · Biocos Cosmetics distributor in Afghanistan' },
  description: 'Green View Trading Ltd is an authorised distributor of Biocos Cosmetics in Afghanistan. Browse the product catalogue and contact us on WhatsApp.',
};

export default async function Home() {
  const c = await company();
  const loc = await locale();
  const products = await publicProducts(await dbReady(), { limit: 8 });
  const wa = waLink(c.whatsapp, 'Assalam-o-Alaikum, I would like to order Biocos products.');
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
              <img src="/logo.png" alt="Green View Trading Ltd" width={72} height={72} className="s-hlogo-gv" />
              <img src="/biocos-logo.png" alt="Biocos Cosmetics" width={96} height={45} className="s-hlogo-bc" />
            </div>
          </div>
          <div className="s-hero-cta">
            <Link href="/catalogue" className="s-btn">{t(loc, 'View products')}</Link>
            {wa ? <a href={wa} className="s-btn outline" target="_blank" rel="noopener">{t(loc, 'Order on WhatsApp')}</a>
              : <Link href="/contact" className="s-btn outline">{t(loc, 'Contact us')}</Link>}
          </div>
        </div>
      </section>

      <section className="s-sec">
        <div className="s-sec-head">
          <h2>{t(loc, 'Our products')}</h2>
          <Link href="/catalogue">{t(loc, 'See all')} →</Link>
        </div>
        {products.length === 0
          ? <p className="s-empty">{t(loc, 'Our product catalogue is being prepared. Please contact us for the current product list.')}</p>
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
