import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { dbReady, locale } from '@/lib/server/context.ts';
import { t } from '@/lib/i18n.ts';
import { publicProducts } from '@/lib/core/products.ts';
import { amt } from '@/lib/core/util.ts';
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
    openGraph: { title: p.name, images: p.image ? [p.image] : ['/logo-512-v3.png'] },
  };
}

export default async function ProductDetail({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ sent?: string; error?: string }> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const p = await find(slug);
  if (!p) notFound();
  const c = await company();
  const loc = await locale();
  const wa = waLink(c.whatsapp, `Assalam-o-Alaikum, I would like to order: ${p.name}`);
  return (
    <section className="s-sec">
      <p className="s-crumb"><Link href="/catalogue">← {t(loc, 'All products')}</Link></p>
      <div className="s-detail">
        <div className="s-detail-img">
          {p.image ? <img src={p.image} alt={p.name} /> : <span className="pcard-ph big" aria-hidden="true">{p.name.slice(0, 1)}</span>}
        </div>
        <div className="s-detail-body">
          {p.category && <span className="pcard-cat">{p.category}</span>}
          <h1>{p.name}</h1>
          {p.name_ur && <p className="pcard-ur" dir="rtl" style={{ fontSize: 20 }}>{p.name_ur}</p>}
          <p className="s-price">{p.price !== null ? amt(p.price).replace(/\.00$/, '') : t(loc, 'Ask for price')}</p>
          {p.description && <p style={{ whiteSpace: 'pre-line' }}>{p.description}</p>}
          {wa && (
            <a href={wa} className="s-wa" target="_blank" rel="noopener">
              <svg viewBox="0 0 32 32" width="26" height="26" aria-hidden="true"><path fill="currentColor" d="M16 3C8.8 3 3 8.7 3 15.8c0 2.5.7 4.9 2 7L3 29l6.4-2c2 1.1 4.3 1.7 6.6 1.7 7.2 0 13-5.7 13-12.8S23.2 3 16 3zm0 23.4c-2.1 0-4.1-.6-5.9-1.7l-.4-.3-3.8 1.2 1.2-3.7-.3-.4c-1.2-1.8-1.9-3.9-1.9-6 0-5.9 4.9-10.6 11-10.6s11 4.8 11 10.6-4.9 10.9-10.9 10.9zm6-7.9c-.3-.2-2-1-2.3-1.1-.3-.1-.5-.2-.8.2l-1 1.3c-.2.2-.4.3-.7.1-.3-.2-1.4-.5-2.7-1.7-1-.9-1.7-2-1.9-2.3-.2-.3 0-.5.1-.7l.5-.6.3-.6c.1-.2 0-.4 0-.6l-1.1-2.6c-.3-.7-.6-.6-.8-.6h-.7c-.2 0-.6.1-.9.4-.3.3-1.2 1.1-1.2 2.8s1.2 3.2 1.4 3.5c.2.2 2.4 3.6 5.8 5 .8.3 1.4.5 1.9.7.8.3 1.5.2 2.1.1.6-.1 2-.8 2.2-1.6.3-.8.3-1.4.2-1.6-.1-.1-.3-.2-.6-.4z"/></svg>
              <span><b>{t(loc, 'Ask on WhatsApp')}</b><small dir="ltr">+{c.whatsapp}</small></span>
            </a>
          )}
        </div>
      </div>
      {!wa && (
        <div style={{ maxWidth: 560, marginTop: 32 }}>
          <h2>{t(loc, 'Ask about')} {p.name}</h2>
          <InquiryForm back={`/catalogue/${p.slug}`} product={p.name} sent={sp.sent === '1'} error={sp.error} loc={loc} />
        </div>
      )}
    </section>
  );
}
