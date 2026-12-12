import type { Metadata } from 'next';
import { company, waLink } from '../site-data.ts';
import { InquiryForm } from '../inquiry-form.tsx';
import { locale } from '@/lib/server/context.ts';
import { t } from '@/lib/i18n.ts';

export const metadata: Metadata = { title: 'Contact', description: 'Contact Green View Trading Ltd for Biocos Cosmetics prices and supply in Afghanistan.' };

export default async function Contact({ searchParams }: { searchParams: Promise<{ sent?: string; error?: string }> }) {
  const sp = await searchParams;
  const c = await company();
  const loc = await locale();
  const wa = waLink(c.whatsapp, 'Assalam-o-Alaikum, I would like to know about Biocos products.');
  return (
    <section className="s-sec">
      <h1 className="s-title">{t(loc, 'Contact us')}</h1>
      <div className="s-contact">
        <div className="s-contact-info">
          {wa && <a href={wa} className="s-btn" target="_blank" rel="noopener">{t(loc, 'Chat on WhatsApp')}</a>}
          {c.phone && <p><b>{t(loc, 'Phone')}</b><br /><a href={`tel:${c.phone.replace(/[^0-9+]/g, '')}`} dir="ltr">{c.phone}</a></p>}
          {c.email && <p><b>{t(loc, 'Email')}</b><br /><a href={`mailto:${c.email}`}>{c.email}</a></p>}
          {c.address && <p><b>{t(loc, 'Address')}</b><br /><span style={{ whiteSpace: 'pre-line' }}>{c.address}</span></p>}
          {!wa && !c.phone && !c.email && !c.address && <p className="s-empty">{t(loc, 'Please use the form to send us a message.')}</p>}
        </div>
        <div>
          <h2 style={{ marginTop: 0 }}>{t(loc, 'Send a message')}</h2>
          <InquiryForm back="/contact" sent={sp.sent === '1'} error={sp.error} loc={loc} />
        </div>
      </div>
    </section>
  );
}
