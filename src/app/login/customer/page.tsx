import Link from 'next/link';
import { locale } from '@/lib/server/context.ts';
import { t } from '@/lib/i18n.ts';
import { company, waLink } from '../../(site)/site-data.ts';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Customer login' };

// Customer accounts (order history, balance, statements) come with the customer module.
// Until then this page says so plainly and offers WhatsApp and the inquiry form.
export default async function CustomerLogin() {
  const loc = await locale();
  const c = await company();
  const wa = waLink(c.whatsapp, 'Assalam-o-Alaikum, I would like to open a customer account.');
  return (
    <main className="auth">
      <div className="card">
        <Link href="/" aria-label={t(loc, 'Back to website')}><img className="logo" src="/logo-v2.png" alt="Green View Trading Ltd" /></Link>
        <div className="brand-t"><b>GREEN VIEW</b><small>TRADING LTD · BIOCOS</small></div>
        <h1>{t(loc, 'Customer login')}</h1>
        <p style={{ textAlign: 'center' }}>{t(loc, 'Customer accounts are being set up. Soon you will see your orders, payments and balance here.')}</p>
        <p style={{ textAlign: 'center' }} className="muted">{t(loc, 'To order now, contact us:')}</p>
        <div style={{ display: 'grid', gap: 10 }}>
          {wa && <a className="btn" href={wa} target="_blank" rel="noopener" style={{ textAlign: 'center' }}>WhatsApp</a>}
          <Link className="btn secondary" href="/contact" style={{ textAlign: 'center' }}>{t(loc, 'Send an inquiry')}</Link>
        </div>
        <p style={{ textAlign: 'center', margin: '16px 0 0' }}><Link href="/login">← {t(loc, 'Back')}</Link></p>
      </div>
    </main>
  );
}
