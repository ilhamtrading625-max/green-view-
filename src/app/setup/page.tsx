import { redirect } from 'next/navigation';
import { runSetup, hasAnyUser } from '../actions.ts';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'First-time setup' };

export default async function SetupPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (await hasAnyUser()) redirect('/login/staff');
  const { error } = await searchParams;
  return (
    <main className="auth">
      <div className="card" style={{ maxWidth: 480 }}>
        <img className="logo" src="/logo-v4.png" alt="Green View Trading Ltd" />
        <div className="brand-t"><b>GREEN VIEW</b><small>TRADING LTD · BIOCOS</small></div>
        <h1>First-time setup</h1>
        <p className="muted">
          This creates the database tables and the owner account. It works only once: after the owner exists this page closes.
        </p>
        {error && <div className="alert error">{error}</div>}
        <form action={runSetup} className="form">
          <label>Setup key (the SETUP_KEY you saved in Hostinger)<input name="setup_key" type="password" required /></label>
          <label>Owner name<input name="name" required /></label>
          <label>Owner email<input name="email" type="email" required /></label>
          <label>Owner mobile (optional)<input name="phone" placeholder="07XXXXXXXX" /></label>
          <label>Password (at least 8 characters)<input name="password" type="password" minLength={8} required /></label>
          <label>Repeat password<input name="password2" type="password" minLength={8} required /></label>
          <button className="btn" type="submit">Create system and owner account</button>
        </form>
      </div>
    </main>
  );
}
