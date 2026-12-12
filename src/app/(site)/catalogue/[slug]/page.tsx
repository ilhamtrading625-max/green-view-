import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { dbReady } from '@/lib/server/context.ts';
import { publicProducts } from '@/lib/core/products.ts';
import { pkr } from '@/lib/core/util.ts';
import { company, waLink } from '../../site-data.ts';
import { InquiryForm } from '../../inquiry-form.tsx';

async function find(slug: string) {
  if (!/^[a-z0-9-]{1,100}$/.test(slug)) return null;
  return (await publicProducts(await dbReady(), { slug }))[0] ?? null;
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const p = await find((await params).slug);
  if (!p) return { title: 'Product not found' };
  return {
    title: p.name,
    description: (p.description ?? `${p.name} by Biocos Cosmetics, available from Green View Trading Ltd.`).slice(0, 160),
    openGraph: { title: p.name, images: p.image ? [p.image] : ['/logo-512.png'] },
  };
}

export default async function ProductDetail({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ sent?: string; error?: string }> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const p = await find(slug);
  if (!p) notFound();
  const c = await company();
  const wa = waLink(c.whatsapp, `Assalam-o-Alaikum, I would like to order: ${p.name}`);
  return (
    <section className="s-sec">
      <p className="s-crumb"><Link href="/catalogue">← All products</Link></p>
      <div className="s-detail">
        <div className="s-detail-img">
          {p.image ? <img src={p.image} alt={p.name} /> : <span className="pcard-ph big" aria-hidden="true">{p.name.slice(0, 1)}</span>}
        </div>
        <div className="s-detail-body">
          {p.category && <span className="pcard-cat">{p.category}</span>}
          <h1>{p.name}</h1>
          {p.name_ur && <p className="pcard-ur" dir="rtl" style={{ fontSize: 20 }}>{p.name_ur}</p>}
          <p className="s-price">{p.price !== null ? pkr(p.price).replace(/\.00$/, '') : 'Ask for price'}</p>
          {p.description && <p style={{ whiteSpace: 'pre-line' }}>{p.description}</p>}
          <div className="s-hero-cta" style={{ justifyContent: 'flex-start' }}>
            {wa && <a href={wa} className="s-btn" target="_blank" rel="noopener">Order on WhatsApp</a>}
            <a href="#inquiry" className="s-btn outline">Send an inquiry</a>
          </div>
        </div>
      </div>
      <div style={{ maxWidth: 560, marginTop: 32 }}>
        <h2>Ask about {p.name}</h2>
        <InquiryForm back={`/catalogue/${p.slug}`} product={p.name} sent={sp.sent === '1'} error={sp.error} />
      </div>
    </section>
  );
}
