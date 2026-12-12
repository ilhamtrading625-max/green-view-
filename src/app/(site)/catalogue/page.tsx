import Link from 'next/link';
import type { Metadata } from 'next';
import { dbReady } from '@/lib/server/context.ts';
import { publicCategories, publicProducts } from '@/lib/core/products.ts';
import { ProductCard } from '../product-card.tsx';

export const metadata: Metadata = {
  title: 'Biocos products',
  description: 'Browse Biocos Cosmetics products supplied by Green View Trading Ltd in Afghanistan.',
};

export default async function Catalogue({ searchParams }: { searchParams: Promise<{ q?: string; c?: string }> }) {
  const sp = await searchParams;
  const db = await dbReady();
  const [items, cats] = await Promise.all([publicProducts(db, { q: sp.q, category: sp.c }), publicCategories(db)]);
  const link = (c?: string) => {
    const qs = new URLSearchParams();
    if (sp.q) qs.set('q', sp.q);
    if (c) qs.set('c', c);
    const s = qs.toString();
    return `/catalogue${s ? `?${s}` : ''}`;
  };
  return (
    <section className="s-sec">
      <h1 className="s-title">Biocos products</h1>
      <form method="get" className="s-search" role="search">
        {sp.c && <input type="hidden" name="c" value={sp.c} />}
        <input name="q" defaultValue={sp.q ?? ''} placeholder="Search products" aria-label="Search products" />
        <button className="s-btn" type="submit">Search</button>
      </form>
      {cats.length > 0 && (
        <nav className="s-chips" aria-label="Categories">
          <Link href={link()} className={!sp.c ? 'on' : ''}>All</Link>
          {cats.map((c) => <Link key={c} href={link(c)} className={sp.c === c ? 'on' : ''}>{c}</Link>)}
        </nav>
      )}
      {items.length === 0
        ? <p className="s-empty">{sp.q || sp.c ? 'No products found. Try another search.' : 'Our product catalogue is being prepared. Please contact us for the current product list.'}</p>
        : <div className="pgrid">{items.map((p) => <ProductCard key={p.slug} p={p} />)}</div>}
    </section>
  );
}
