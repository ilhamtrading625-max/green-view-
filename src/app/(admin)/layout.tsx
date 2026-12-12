import Link from 'next/link';
import { pageGuard, locale } from '@/lib/server/context.ts';
import { signOut, setLanguage } from '../actions.ts';
import { t } from '@/lib/i18n.ts';
import { MENU } from './menu-items.ts';
import { BottomNav, SideNav, type NavItem } from './nav.tsx';

export const dynamic = 'force-dynamic';

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { user, perms } = await pageGuard();
  const loc = await locale();
  const isOwner = user.user_type === 'owner';
  const items: NavItem[] = MENU.filter(([, , p]) => isOwner || perms.has(p))
    .map(([label, href, , ready, icon, short]) => ({ href, label: t(loc, label), ready, icon, short: short ? t(loc, short) : undefined }));

  const langForm = (
    <form action={setLanguage} className="inline">
      <input type="hidden" name="locale" value={loc === 'fa' ? 'en' : 'fa'} />
      <button className="icon-btn" type="submit" aria-label={loc === 'fa' ? 'English' : 'فارسی'} style={{ width: 'auto', padding: '0 12px' }}>{loc === 'fa' ? 'EN' : 'فارسی'}</button>
    </form>
  );
  const outForm = (
    <form action={signOut} className="inline">
      <button className="icon-btn" type="submit" aria-label={t(loc, 'Sign out')}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" /></svg>
      </button>
    </form>
  );

  return (
    <div className="shell">
      <aside className="side">
        <Link href="/" className="brand" title="Open website">
          <img src="/logo.png" alt="Green View Trading Ltd – open website" />
          <div><b>Green View</b><small>Trading Ltd · Biocos</small></div>
        </Link>
        <SideNav items={items} />
        <div className="foot"><span style={{ flex: 1 }}>{user.name}</span>{langForm}{outForm}</div>
      </aside>
      <div className="content">
        <header className="mobile-head">
          <Link href="/" className="logo-link" title="Open website"><img src="/logo.png" alt="Green View Trading Ltd – open website" /></Link>
          <span className="t"><b>Green View</b><small>Trading Ltd · Biocos</small></span>
          {langForm}
        </header>
        <main className="main">{children}</main>
      </div>
      <BottomNav items={items} moreLabel={t(loc, 'More')} />
    </div>
  );
}
