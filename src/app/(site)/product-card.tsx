import Link from 'next/link';
import type { PublicProduct } from '@/lib/core/products.ts';
import { amt } from '@/lib/core/util.ts';
import { t } from '@/lib/i18n.ts';

export function ProductCard({ p, loc }: { p: PublicProduct; loc: string }) {
  return (
    <Link href={`/catalogue/${p.slug}`} className="pcard">
      <span className="pcard-img">
        {p.image ? <img src={p.image} alt={p.name} loading="lazy" /> : <span className="pcard-ph" aria-hidden="true">{p.name.slice(0, 1)}</span>}
      </span>
      <span className="pcard-body">
        {p.category && <span className="pcard-cat">{p.category}</span>}
        <b>{p.name}</b>
        {p.name_ur && <span className="pcard-ur" dir="rtl">{p.name_ur}</span>}
        <span className="pcard-price">{p.price !== null ? amt(p.price).replace(/\.00$/, '') : t(loc, 'Ask for price')}</span>
      </span>
    </Link>
  );
}
