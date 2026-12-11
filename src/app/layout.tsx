import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'Green View Trading Ltd', template: '%s · Green View' },
  description: 'Authorised distributor of Biocos Cosmetics in Pakistan',
  icons: { icon: '/favicon.png' },
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const loc = (await cookies()).get('gv_locale')?.value === 'ur' ? 'ur' : 'en';
  return (
    <html lang={loc} dir={loc === 'ur' ? 'rtl' : 'ltr'}>
      <body>{children}</body>
    </html>
  );
}
