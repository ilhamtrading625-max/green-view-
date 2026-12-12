import Link from 'next/link';
import type { Metadata } from 'next';
import { dbReady } from '@/lib/server/context.ts';
import { publicProducts } from '@/lib/core/products.ts';
import { company, waLink } from './site-data.ts';
import { ProductCard } from './product-card.tsx';

export const metadata: Metadata = {
  title: { absolute: 'Green View Trading Ltd · Biocos Cosmetics distributor in Afghanistan' },
  description: 'Green View Trading Ltd is an authorised distributor of Biocos Cosmetics in Afghanistan. Browse the product catalogue and contact us on WhatsApp.',
};

export default async function Home() {
  const c = await company();
  const products = await publicProducts(await dbReady(), { limit: 8 });
  const wa = waLink(c.whatsapp, 'Assalam-o-Alaikum, I would like to order Biocos products.');
  return (
    <>
      <section className="s-hero">
        <div className="s-hero-in">
          <img src="/logo.png" alt="Green View Trading Ltd" width={120} height={120} className="s-hero-logo" />
          <h1>{c.tagline}</h1>
          <p>Genuine Biocos cosmetics for shops, retailers and distributors across Afghanistan, supplied by {c.name}.</p>
          <div className="s-hero-cta">
            <Link href="/catalogue" className="s-btn">View products</Link>
            {wa ? <a href={wa} className="s-btn light" target="_blank" rel="noopener">Order on WhatsApp</a>
              : <Link href="/contact" className="s-btn light">Contact us</Link>}
          </div>
        </div>
      </section>

      <section className="s-sec">
        <div className="s-sec-head">
          <h2>Our products</h2>
          <Link href="/catalogue">See all →</Link>
        </div>
        {products.length === 0
          ? <p className="s-empty">Our product catalogue is being prepared. Please contact us for the current product list.</p>
          : <div className="pgrid">{products.map((p) => <ProductCard key={p.slug} p={p} />)}</div>}
      </section>

      <section className="s-sec">
        <div className="s-points">
          <div><b>Authorised distributor</b><p>We buy directly from Biocos and supply genuine stock.</p></div>
          <div><b>Fresh stock</b><p>Every batch is recorded with its expiry date, and the earliest-expiring stock is sent out first.</p></div>
          <div><b>Across Afghanistan</b><p>We supply through our provincial distributors and directly to retailers.</p></div>
        </div>
      </section>

      <section className="s-sec">
        <div className="s-cta">
          <div>
            <h2>Want to sell Biocos in your area?</h2>
            <p>Shops and distributors can contact us for prices and supply.</p>
          </div>
          <Link href="/contact" className="s-btn">Send an inquiry</Link>
        </div>
      </section>
    </>
  );
}
