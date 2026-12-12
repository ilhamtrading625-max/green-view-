import Link from 'next/link';
import type { Metadata } from 'next';
import { company } from '../site-data.ts';

export const metadata: Metadata = { title: 'About us', description: 'About Green View Trading Ltd, authorised distributor of Biocos Cosmetics in Pakistan.' };

export default async function About() {
  const c = await company();
  return (
    <section className="s-sec s-narrow">
      <h1 className="s-title">About {c.name}</h1>
      {c.about
        ? <p style={{ whiteSpace: 'pre-line' }}>{c.about}</p>
        : (
          <>
            <p>{c.name} is an authorised distributor of Biocos Cosmetics in Pakistan.</p>
            <p>We buy directly from Biocos and supply shops and retailers, and work with distributors in different provinces of Pakistan.</p>
          </>
        )}
      <p><Link href="/contact" className="s-btn">Contact us</Link></p>
    </section>
  );
}
