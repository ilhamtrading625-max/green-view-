'use client';
// Website menu: a bar fixed at the bottom of the screen on phones, inline in the header on wide screens.
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LangSwitch } from '../lang-switch.tsx';
import type { Locale } from '@/lib/i18n.ts';

const ICONS: Record<string, React.ReactNode> = {
  home: <path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" />,
  products: <><rect x="4" y="4" width="7" height="7" rx="1.5" /><rect x="13" y="4" width="7" height="7" rx="1.5" /><rect x="4" y="13" width="7" height="7" rx="1.5" /><rect x="13" y="13" width="7" height="7" rx="1.5" /></>,
  about: <><circle cx="12" cy="12" r="9" /><path d="M12 11v6M12 7.5v.01" /></>,
  login: <><path d="M15 3h3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-3" /><path d="M10 17l5-5-5-5" /><path d="M15 12H4" /></>,
  contact: <path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2" />,
};

export function SiteNav({ items, lang, dir }: { items: Array<{ href: string; label: string; icon: string }>; lang: Locale; dir?: 'rtl' | 'ltr' }) {
  const path = usePathname() ?? '/';
  return (
    <nav className="site-nav" aria-label="Website" dir={dir}>
      {items.map((i) => {
        const on = i.href === '/' ? path === '/' : path.startsWith(i.href);
        return (
          <Link key={i.href} href={i.href} className={on ? 'on' : ''} aria-current={on ? 'page' : undefined}>
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ICONS[i.icon]}</svg>
            <span>{i.label}</span>
          </Link>
        );
      })}
      <div className="site-nav-lang"><LangSwitch current={lang} className="nav-lang" /></div>
    </nav>
  );
}
