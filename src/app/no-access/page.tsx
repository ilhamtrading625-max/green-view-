import Link from 'next/link';
import { locale } from '@/lib/server/context.ts';
import { t } from '@/lib/i18n.ts';

export const metadata = { title: 'Access denied' };

export default async function NoAccess() {
  const loc = await locale();
  return (
    <main className="auth">
      <div className="card">
        <img className="logo" src="/logo-v2.png" alt="" />
        <div className="brand-t"><b>GREEN VIEW</b><small>TRADING LTD · BIOCOS</small></div>
        <h1>{t(loc, 'Access denied')}</h1>
        <p>{t(loc, 'You do not have permission for that page. Ask the owner if you need access.')}</p>
        <p><Link className="btn" href="/dashboard">{t(loc, 'Back to dashboard')}</Link></p>
      </div>
    </main>
  );
}
