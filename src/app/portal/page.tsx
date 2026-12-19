import { redirect } from 'next/navigation';
import { currentUser, db, locale } from '@/lib/server/context.ts';
import { t } from '@/lib/i18n.ts';
import { signOut } from '../actions.ts';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Distributor portal' };

// Distributor portal home. Full portal (stock, orders, sales, statements) arrives in Phase 8.
export default async function Portal() {
  const user = await currentUser();
  if (!user) redirect('/login/staff');
  if (user.user_type !== 'distributor') redirect('/dashboard');
  const loc = await locale();
  const dist = await db().one<{ name: string; business_name: string | null }>('SELECT name, business_name FROM distributors WHERE id = ?', [user.distributor_id]);
  return (
    <main className="auth">
      <div className="card">
        <img className="logo" src="/logo-v4.png" alt="" />
        <div className="brand-t"><b>GREEN VIEW</b><small>TRADING LTD · BIOCOS</small></div>
        <h1>{dist?.business_name || dist?.name}</h1>
        <p>{t(loc, 'Welcome,')} {user.name}. {t(loc, 'Your stock, orders and account statement will appear here.')}</p>
        <form action={signOut}><button className="btn secondary" type="submit">{t(loc, 'Sign out')}</button></form>
      </div>
    </main>
  );
}
