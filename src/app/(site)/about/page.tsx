import Link from 'next/link';
import type { Metadata } from 'next';
import { company } from '../site-data.ts';
import { locale } from '@/lib/server/context.ts';
import { t } from '@/lib/i18n.ts';

export const metadata: Metadata = { title: 'About us', description: 'About Green View Trading Ltd, authorised distributor of Biocos Cosmetics in Afghanistan.' };

export default async function About() {
  const c = await company();
  const loc = await locale();
  return (
    <section className="s-sec s-narrow">
      <h1 className="s-title">{t(loc, 'About')} {c.name}</h1>
      {c.about
        ? <p style={{ whiteSpace: 'pre-line' }}>{c.about}</p>
        : (
          <>
            <p>{c.name} {t(loc, 'is an authorised distributor of Biocos Cosmetics in Afghanistan.')}</p>
            <p>{t(loc, 'We buy directly from Biocos and supply shops and retailers, and work with distributors in different provinces of Afghanistan.')}</p>
          </>
        )}
      <p><Link href="/contact" className="s-btn">{t(loc, 'Contact us')}</Link></p>
    </section>
  );
}
