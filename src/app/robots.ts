import type { MetadataRoute } from 'next';
import { headers } from 'next/headers';

export default async function robots(): Promise<MetadataRoute.Robots> {
  const h = await headers();
  const base = `${h.get('x-forwarded-proto') ?? 'https'}://${h.get('host') ?? 'localhost'}`;
  return {
    rules: {
      userAgent: '*',
      allow: ['/', '/catalogue', '/about', '/contact', '/media/'],
      disallow: ['/login', '/setup', '/dashboard', '/products', '/users', '/activity', '/settings', '/inquiries', '/menu', '/portal', '/no-access', '/biocos', '/rates'],
    },
    sitemap: `${base}/sitemap.xml`,
  };
}
