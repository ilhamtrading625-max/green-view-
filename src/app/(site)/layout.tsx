import Link from 'next/link';
import { locale } from '@/lib/server/context.ts';
import { isRtl, t } from '@/lib/i18n.ts';
import { LangSwitch } from '../lang-switch.tsx';
import { company, waLink } from './site-data.ts';
import { SiteNav } from './site-nav.tsx';

export const dynamic = 'force-dynamic';

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const c = await company();
  const loc = await locale();
  const wa = waLink(c.whatsapp, 'Assalam-o-Alaikum, I would like to know about Biocos products.');
  return (
    <div className="site">
      <header className="site-head" dir="ltr">
        <Link href="/" className="site-brand">
          <img className="logo-flat" src="/logo-flat-v1.png" alt="" width={130} height={108} />
          <span><b>Green View</b><small>Trading Ltd</small></span>
        </Link>
        <div className="site-actions">
          <LangSwitch current={loc} className="site-lang" />
          <Link href="/login" className="site-login">{t(loc, 'Login')}</Link>
        </div>
        <SiteNav items={[
          { href: '/', label: t(loc, 'Home'), icon: 'home' },
          { href: '/catalogue', label: t(loc, 'Products'), icon: 'products' },
          { href: '/about', label: t(loc, 'About'), icon: 'about' },
          { href: '/contact', label: t(loc, 'Contact'), icon: 'contact' },
        ]} lang={loc} dir={isRtl(loc) ? 'rtl' : 'ltr'} />
      </header>
      <main>{children}</main>
      <footer className="site-foot">
        <div className="sf-in">
          <div className="sf-brand">
            <img src="/logo-v4.png" alt="" width={56} height={56} />
            <div><b>{c.name}</b><span>{t(loc, c.tagline)}</span></div>
            <img src="/biocos-logo.png" alt="Biocos Cosmetics" className="sf-biocos" width={86} height={40} />
          </div>
          <div className="sf-contacts">
            {c.address && (
              <a className="sf-row" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(c.address)}`} target="_blank" rel="noopener">
                <i className="sf-ic loc" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z" /></svg></i>
                <span><small>{t(loc, 'Address')}</small>{c.address}</span>
              </a>
            )}
            {c.phone && (
              <a className="sf-row" href={`tel:${c.phone.replace(/[^0-9+]/g, '')}`}>
                <i className="sf-ic tel" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zm0 3v13h10V5H7zm5 14.2a1 1 0 1 0 0 2 1 1 0 0 0 0-2z" /></svg></i>
                <span><small>{t(loc, 'Phone')}</small><bdi dir="ltr">{c.phone}</bdi></span>
              </a>
            )}
            {wa && (
              <a className="sf-row" href={wa} target="_blank" rel="noopener">
                <i className="sf-ic wa" aria-hidden="true"><svg viewBox="0 0 24 24" width="21" height="21" fill="currentColor"><path d="M17.5 14.4c-.3-.1-1.7-.8-2-.9-.3-.1-.5-.1-.7.1-.2.3-.8.9-.9 1.1-.2.2-.3.2-.6.1-.3-.1-1.2-.5-2.3-1.4-.9-.8-1.4-1.7-1.6-2-.2-.3 0-.5.1-.6l.4-.5c.1-.2.2-.3.3-.5.1-.2 0-.4 0-.5l-.9-2.2c-.2-.6-.5-.5-.7-.5h-.6c-.2 0-.5.1-.8.4-.3.3-1 1-1 2.4s1 2.8 1.2 3c.1.2 2 3.1 4.9 4.3.7.3 1.2.5 1.7.6.7.2 1.3.2 1.8.1.6-.1 1.7-.7 1.9-1.4.2-.7.2-1.2.2-1.4-.1-.1-.3-.2-.6-.3zM12 21.8a9.8 9.8 0 0 1-5-1.4l-.4-.2-3.7 1 1-3.6-.2-.4A9.8 9.8 0 1 1 12 21.8zm0-21.6A11.8 11.8 0 0 0 1.9 18l-1.7 6 6.2-1.6A11.8 11.8 0 1 0 12 .2z" /></svg></i>
                <span><small>WhatsApp</small><bdi dir="ltr">+{c.whatsapp}</bdi></span>
              </a>
            )}
            {c.email && (
              <a className="sf-row" href={`mailto:${c.email}`}>
                <i className="sf-ic mail" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20"><path fill="#4285f4" d="M2 6.5V18a2 2 0 0 0 2 2h2.5V10L12 14l5.5-4v10H20a2 2 0 0 0 2-2V6.5l-2.4-1.8L12 10.3 4.4 4.7z" /><path fill="#ea4335" d="M6.5 10 2 6.5A2.2 2.2 0 0 1 4.4 4.7L12 10.3l7.6-5.6A2.2 2.2 0 0 1 22 6.5L17.5 10 12 14z" /></svg></i>
                <span><small>Gmail</small><bdi dir="ltr">{c.email}</bdi></span>
              </a>
            )}
          </div>
          <nav className="sf-links">
            <Link href="/catalogue">{t(loc, 'Products')}</Link>
            <Link href="/about">{t(loc, 'About us')}</Link>
            <Link href="/contact">{t(loc, 'Contact')}</Link>
            <Link href="/login">{t(loc, 'Login')}</Link>
          </nav>
          <p className="site-copy">© {new Date().getFullYear()} {c.name}. {t(loc, 'Biocos is a trademark of its owner.')}</p>
        </div>
      </footer>
      {wa && (
        <a className="wa-float" href={wa} target="_blank" rel="noopener" aria-label="WhatsApp">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M17.5 14.4c-.3-.1-1.7-.8-2-.9-.3-.1-.5-.1-.7.1-.2.3-.8.9-.9 1.1-.2.2-.3.2-.6.1-.3-.1-1.2-.5-2.3-1.4-.9-.8-1.4-1.7-1.6-2-.2-.3 0-.5.1-.6l.4-.5c.1-.2.2-.3.3-.5.1-.2 0-.4 0-.5l-.9-2.2c-.2-.6-.5-.5-.7-.5h-.6c-.2 0-.5.1-.8.4-.3.3-1 1-1 2.4s1 2.8 1.2 3c.1.2 2 3.1 4.9 4.3.7.3 1.2.5 1.7.6.7.2 1.3.2 1.8.1.6-.1 1.7-.7 1.9-1.4.2-.7.2-1.2.2-1.4-.1-.1-.3-.2-.6-.3zM12 21.8a9.8 9.8 0 0 1-5-1.4l-.4-.2-3.7 1 1-3.6-.2-.4A9.8 9.8 0 1 1 12 21.8zm0-21.6A11.8 11.8 0 0 0 1.9 18l-1.7 6 6.2-1.6A11.8 11.8 0 1 0 12 .2z" /></svg>
        </a>
      )}
    </div>
  );
}
