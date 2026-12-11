import Link from 'next/link';

export const metadata = { title: 'Access denied' };

export default function NoAccess() {
  return (
    <main className="auth">
      <div className="card">
        <img className="logo" src="/logo.png" alt="" />
        <div className="brand-t"><b>GREEN VIEW</b><small>TRADING LTD · BIOCOS</small></div>
        <h1>Access denied</h1>
        <p>You do not have permission for that page. Ask the owner if you need access.</p>
        <p><Link className="btn" href="/dashboard">Back to dashboard</Link></p>
      </div>
    </main>
  );
}
