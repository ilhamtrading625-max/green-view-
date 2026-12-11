import { pageGuard, locale } from '@/lib/server/context.ts';
import { signOut, setLanguage } from '../actions.ts';
import { t } from '@/lib/i18n.ts';
import { MENU } from './menu-items.ts';
import { BottomNav, Icon, SideNav, type NavItem } from './nav.tsx';

export const dynamic = 'force-dynamic';

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { user, perms } = await pageGuard();
  const loc = await locale();
  const isOwner = user.user_type === 'owner';
  const items: NavItem[] = MENU.filter(([, , p]) => isOwner || perms.has(p))
    .map(([label, href, , ready, icon]) => ({ href, label: t(loc, label), ready, icon }));

  const langForm = (
    <form action={setLanguage} className="inline">
      <input type="hidden" name="locale" value={loc === 'ur' ? 'en' : 'ur'} />
      <button className="icon-btn" type="submit" aria-label={loc === 'ur' ? 'English' : 'اردو'}>{loc === 'ur' ? 'EN' : 'اردو'}</button>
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
        <div className="brand">
          <img src="/logo.png" alt="Green View Trading Ltd" />
          <b>GREEN VIEW</b>
          <small>TRADING LTD · BIOCOS</small>
        </div>
        <SideNav items={items} />
        <div style={{ marginTop: 'auto', display: 'flex', alignItems: 'center', gap: 8 }}>
          <span className="who" style={{ flex: 1 }}><Icon name="user" size={16} /> {user.name}</span>
          {langForm}{outForm}
        </div>
      </aside>
      <div style={{ flex: 1, minWidth: 0 }}>
        <header className="mobile-head">
          <img src="/logo.png" alt="Green View Trading Ltd" />
          <span className="t"><b>GREEN VIEW</b><small>TRADING LTD · BIOCOS</small></span>
          {langForm}{outForm}
        </header>
        <main className="main">{children}</main>
      </div>
      <BottomNav items={items} moreLabel={t(loc, 'More')} />
    </div>
  );
}
