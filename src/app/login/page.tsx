import Link from 'next/link';
import { redirect } from 'next/navigation';
import { hasAnyUser } from '../actions.ts';
import { currentUser, locale } from '@/lib/server/context.ts';
import { t } from '@/lib/i18n.ts';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Login' };

// Login chooser: staff/distributors or customers.
export default async function LoginChooser() {
  if (!(await hasAnyUser())) redirect('/setup');
  const user = await currentUser();
  if (user) redirect(user.user_type === 'distributor' ? '/portal' : '/dashboard');
  const loc = await locale();
  return (
    <main className="auth">
      <div className="card">
        <Link href="/" aria-label={t(loc, 'Back to website')}><img className="logo" src="/logo-v5.png" alt="Green View Trading Ltd" /></Link>
        <div className="brand-t"><b>GREEN VIEW</b><small>TRADING LTD · BIOCOS</small></div>
        <h1>{t(loc, 'Login')}</h1>
        <div className="choose">
          <Link href="/login/staff" className="choice">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="7" width="18" height="13" rx="2" /><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></svg>
            <span><b>{t(loc, 'Staff login')}</b><small>{t(loc, 'Owner, employees and distributors')}</small></span>
          </Link>
          <Link href="/login/customer" className="choice">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></svg>
            <span><b>{t(loc, 'Customer login')}</b><small>{t(loc, 'Shops and customers')}</small></span>
          </Link>
        </div>
        <p style={{ textAlign: 'center', margin: '16px 0 0' }}><Link href="/">← {t(loc, 'Back to website')}</Link></p>
      </div>
    </main>
  );
}
