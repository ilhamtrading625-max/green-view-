import Link from 'next/link';
import { locale } from '@/lib/server/context.ts';
import { t } from '@/lib/i18n.ts';
import { LangSwitch } from '../lang-switch.tsx';
import { company, waLink } from './site-data.ts';

export const dynamic = 'force-dynamic';

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const c = await company();
  const loc = await locale();
  const wa = waLink(c.whatsapp, 'Assalam-o-Alaikum, I would like to know about Biocos products.');
  return (
    <div className="site">
      <header className="site-head">
        <Link href="/" className="site-brand">
          <img src="/logo.png" alt="" width={64} height={64} />
          <span><b>Green View</b><small>Trading Ltd</small><i className="site-biocos"><img src="/biocos-logo.png" alt="Biocos Cosmetics" width={68} height={32} /></i></span>
        </Link>
        <div className="site-actions">
          <LangSwitch current={loc} className="site-lang" />
          <Link href="/login" className="site-login">{t(loc, 'Login')}</Link>
        </div>
        <nav className="site-nav" aria-label="Website">
          <Link href="/">{t(loc, 'Home')}</Link>
          <Link href="/catalogue">{t(loc, 'Products')}</Link>
          <Link href="/about">{t(loc, 'About')}</Link>
          <Link href="/contact">{t(loc, 'Contact')}</Link>
        </nav>
      </header>
      <main>{children}</main>
      <footer className="site-foot">
        <div className="site-foot-in">
          <div>
            <b>{c.name}</b>
            <p>{t(loc, c.tagline)}</p>
          </div>
          <div>
            {c.address && <p>{c.address}</p>}
            {c.phone && <p><a href={`tel:${c.phone.replace(/[^0-9+]/g, '')}`} dir="ltr">{c.phone}</a></p>}
            {c.email && <p><a href={`mailto:${c.email}`}>{c.email}</a></p>}
          </div>
          <div className="site-foot-links">
            <Link href="/catalogue">{t(loc, 'Products')}</Link>
            <Link href="/about">{t(loc, 'About us')}</Link>
            <Link href="/contact">{t(loc, 'Contact')}</Link>
          </div>
        </div>
        <p className="site-copy">© {new Date().getFullYear()} {c.name}. {t(loc, 'Biocos is a trademark of its owner.')}</p>
      </footer>
      {wa && (
        <a className="wa-float" href={wa} target="_blank" rel="noopener" aria-label="WhatsApp">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M17.5 14.4c-.3-.1-1.7-.8-2-.9-.3-.1-.5-.1-.7.1-.2.3-.8.9-.9 1.1-.2.2-.3.2-.6.1-.3-.1-1.2-.5-2.3-1.4-.9-.8-1.4-1.7-1.6-2-.2-.3 0-.5.1-.6l.4-.5c.1-.2.2-.3.3-.5.1-.2 0-.4 0-.5l-.9-2.2c-.2-.6-.5-.5-.7-.5h-.6c-.2 0-.5.1-.8.4-.3.3-1 1-1 2.4s1 2.8 1.2 3c.1.2 2 3.1 4.9 4.3.7.3 1.2.5 1.7.6.7.2 1.3.2 1.8.1.6-.1 1.7-.7 1.9-1.4.2-.7.2-1.2.2-1.4-.1-.1-.3-.2-.6-.3zM12 21.8a9.8 9.8 0 0 1-5-1.4l-.4-.2-3.7 1 1-3.6-.2-.4A9.8 9.8 0 1 1 12 21.8zm0-21.6A11.8 11.8 0 0 0 1.9 18l-1.7 6 6.2-1.6A11.8 11.8 0 1 0 12 .2z" /></svg>
        </a>
      )}
    </div>
  );
}
