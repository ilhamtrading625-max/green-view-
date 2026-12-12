import type { MetadataRoute } from 'next';
import { headers } from 'next/headers';
import { dbReady } from '@/lib/server/context.ts';
import { publicProducts } from '@/lib/core/products.ts';

export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const h = await headers();
  const base = `${h.get('x-forwarded-proto') ?? 'https'}://${h.get('host') ?? 'localhost'}`;
  let products: Array<{ slug: string }> = [];
  try { products = await publicProducts(await dbReady()); } catch { products = []; }
  return [
    { url: `${base}/`, changeFrequency: 'weekly', priority: 1 },
    { url: `${base}/catalogue`, changeFrequency: 'weekly', priority: 0.9 },
    { url: `${base}/about`, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${base}/contact`, changeFrequency: 'monthly', priority: 0.6 },
    ...products.map((p) => ({ url: `${base}/catalogue/${p.slug}`, changeFrequency: 'weekly' as const, priority: 0.8 })),
  ];
}
