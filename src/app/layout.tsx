import type { Metadata, Viewport } from 'next';
import { cookies } from 'next/headers';
import { RegisterSW } from './register-sw.tsx';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'Green View Trading Ltd', template: '%s · Green View' },
  description: 'Authorised distributor of Biocos Cosmetics in Pakistan',
  applicationName: 'Green View',
  icons: { icon: '/favicon.png', apple: '/apple-touch-icon.png' },
  appleWebApp: { capable: true, title: 'Green View', statusBarStyle: 'black-translucent' },
  formatDetection: { telephone: false },
};

// App-like behaviour on phones: no pinch zoom, content fills the screen edges.
export const viewport: Viewport = {
  themeColor: '#006d33',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const loc = (await cookies()).get('gv_locale')?.value === 'ur' ? 'ur' : 'en';
  return (
    <html lang={loc} dir={loc === 'ur' ? 'rtl' : 'ltr'}>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&family=Noto+Nastaliq+Urdu:wght@400;600;700&display=swap"
        />
      </head>
      <body>
        {children}
        <RegisterSW />
      </body>
    </html>
  );
}
