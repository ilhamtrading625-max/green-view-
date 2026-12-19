import Link from 'next/link';
import { redirect } from 'next/navigation';
import { signIn, hasAnyUser } from '../../actions.ts';
import { currentUser, locale } from '@/lib/server/context.ts';
import { t } from '@/lib/i18n.ts';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Staff sign in' };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (!(await hasAnyUser())) redirect('/setup');
  const user = await currentUser();
  if (user) redirect(user.user_type === 'distributor' ? '/portal' : '/dashboard');
  const { error } = await searchParams;
  const loc = await locale();
  return (
    <main className="auth">
      <div className="card">
        <img className="logo" src="/logo-v3.png" alt="Green View Trading Ltd" />
        <div className="brand-t"><b>GREEN VIEW</b><small>TRADING LTD · BIOCOS</small></div>
        <h1>{t(loc, 'Staff and distributor sign in')}</h1>
        {error && <div className="alert error">{error}</div>}
        <form action={signIn} className="form">
          <label>{t(loc, 'Email or phone')}<input name="login" required autoComplete="username" /></label>
          <label>{t(loc, 'Password')}<input name="password" type="password" required autoComplete="current-password" /></label>
          <button className="btn" type="submit">{t(loc, 'Sign in')}</button>
        </form>
        <p style={{ textAlign: 'center', margin: '16px 0 0' }}><Link href="/login">← {t(loc, 'Back')}</Link></p>
      </div>
    </main>
  );
}
