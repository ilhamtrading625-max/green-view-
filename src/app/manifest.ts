import type { MetadataRoute } from 'next';

// Makes the site installable as a real phone app (own icon, own window, no browser bar).
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'Green View Trading Ltd',
    short_name: 'Green View',
    description: 'Biocos distribution: stock, sales, distributors and accounts',
    start_url: '/dashboard',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#161616',
    theme_color: '#161616',
    lang: 'en',
    categories: ['business', 'finance', 'productivity'],
    icons: [
      { src: '/icon-192-v3.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icon-512-v3.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icon-maskable-512-v3.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
