import Link from 'next/link';
import { pageGuard, locale } from '@/lib/server/context.ts';
import { signOut, setLanguage } from '../actions.ts';
import { t } from '@/lib/i18n.ts';

export const dynamic = 'force-dynamic';

// Menu items: [label, link, permission needed, ready yet?]
const MENU: Array<[string, string, string, boolean]> = [
  ['Dashboard', '/dashboard', 'dashboard.view', true],
  ['Products', '/products', 'products.view', false],
  ['Inventory', '/inventory', 'inventory.view', false],
  ['Purchases', '/purchases', 'purchases.view', false],
  ['Sales', '/sales', 'sales.view', false],
  ['Customers', '/customers', 'customers.view', false],
  ['Distributors', '/distributors', 'distributors.view', false],
  ['Accounts', '/accounts', 'accounts.view', false],
  ['Expenses', '/expenses', 'expenses.view', false],
  ['Reports', '/reports', 'reports.view', false],
  ['Excel import', '/imports', 'imports.view', false],
  ['Users', '/users', 'users.view', true],
  ['Activity log', '/activity', 'activity.view', true],
];

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { user, perms } = await pageGuard();
  const loc = await locale();
  const isOwner = user.user_type === 'owner';
  return (
    <div className="shell">
      <aside className="side">
        <div className="brand">
          <img src="/logo.png" alt="" />
          <div><b>Green View</b><small>Trading Ltd · Biocos</small></div>
        </div>
        <nav className="nav">
          {MENU.filter(([, , p]) => isOwner || perms.has(p)).map(([label, href, , ready]) => (
            <Link key={href} href={href} className={ready ? '' : 'soon'}>{t(loc, label)}</Link>
          ))}
        </nav>
      </aside>
      <div className="main">
        <div className="top">
          <span className="who">{user.name} · {isOwner ? 'Owner' : 'Staff'}</span>
          <span>
            <form action={setLanguage} className="inline">
              <input type="hidden" name="locale" value={loc === 'ur' ? 'en' : 'ur'} />
              <button className="btn secondary small" type="submit">{loc === 'ur' ? 'English' : 'اردو'}</button>
            </form>{' '}
            <form action={signOut} className="inline">
              <button className="btn secondary small" type="submit">{t(loc, 'Sign out')}</button>
            </form>
          </span>
        </div>
        {children}
      </div>
    </div>
  );
}
