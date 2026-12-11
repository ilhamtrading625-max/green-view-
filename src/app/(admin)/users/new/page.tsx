import { pageGuard, db } from '@/lib/server/context.ts';
import { addUser } from '../actions.ts';

export const metadata = { title: 'Add user' };

export default async function NewUser({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  await pageGuard('users.manage');
  const { error } = await searchParams;
  const roles = await db().all<{ name: string; description: string | null }>('SELECT name, description FROM roles WHERE is_system = 0 ORDER BY name');
  return (
    <>
      <h1>Add employee</h1>
      {error && <div className="alert error">{error}</div>}
      <form action={addUser} className="form card">
        <label>Name<input name="name" required /></label>
        <label>Email (optional if phone given)<input name="email" type="email" /></label>
        <label>Mobile (optional if email given)<input name="phone" placeholder="03XXXXXXXXX" /></label>
        <label>Temporary password (at least 8 characters)<input name="password" type="password" minLength={8} required /></label>
        <fieldset style={{ border: 0, padding: 0 }}>
          <legend style={{ fontWeight: 500, marginBottom: 6 }}>Roles</legend>
          <div className="checks">
            {roles.map((r) => (
              <label key={r.name} title={r.description ?? ''}><input type="checkbox" name="roles" value={r.name} /> {r.name}</label>
            ))}
          </div>
        </fieldset>
        <p className="muted" style={{ margin: 0 }}>Distributor logins are created from the distributor's page (Phase 8).</p>
        <button className="btn" type="submit">Create user</button>
      </form>
    </>
  );
}
