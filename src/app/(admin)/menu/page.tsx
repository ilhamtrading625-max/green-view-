import Link from 'next/link';
import { pageGuard, locale } from '@/lib/server/context.ts';
import { LOCALES, t } from '@/lib/i18n.ts';
import { MENU } from '../menu-items.ts';
import { setLanguage, signOut } from '../../actions.ts';
import { Icon } from '../nav.tsx';

export const metadata = { title: 'Menu' };

// "More" page for phones: every module the user may open.
export default async function MenuPage() {
  const { user, perms } = await pageGuard();
  const loc = await locale();
  const items = MENU.filter(([, , p]) => user.user_type === 'owner' || perms.has(p));
  return (
    <>
      <h1>{t(loc, 'Menu')}</h1>
      <div className="pills">
        {items.map(([label, href, , ready, icon]) => (
          <Link key={href} href={href} className="pill" style={{ textDecoration: 'none', color: 'var(--ink)', opacity: ready ? 1 : 0.45, pointerEvents: ready ? 'auto' : 'none', alignItems: 'center', gap: 8, padding: 16 }}>
            <span style={{ color: 'var(--gold)' }}><Icon name={icon} size={24} /></span>
            <b style={{ fontSize: 13, textAlign: 'center' }}>{t(loc, label)}</b>
            {!ready && <span className="note">{t(loc, 'Coming soon')}</span>}
          </Link>
        ))}
      </div>
      <h2 style={{ marginTop: 24, fontSize: 16 }}>🌐 {t(loc, 'Language')}</h2>
      <form action={setLanguage} className="lang-pick">
        <input type="hidden" name="back" value="/menu" />
        {LOCALES.map((l) => (
          <button key={l.code} type="submit" name="locale" value={l.code} lang={l.code} className={l.code === loc ? 'on' : ''} aria-pressed={l.code === loc}>
            {l.label}{l.code === loc ? ' ✓' : ''}
          </button>
        ))}
      </form>
      <form action={signOut} style={{ marginTop: 24 }}>
        <button className="btn secondary" type="submit" style={{ width: '100%' }}>{t(loc, 'Sign out')}</button>
      </form>
    </>
  );
}
