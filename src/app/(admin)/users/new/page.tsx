import { pageGuard, db, locale } from '@/lib/server/context.ts';
import { t } from '@/lib/i18n.ts';
import { addUser } from '../actions.ts';

export const metadata = { title: 'Add user' };

export default async function NewUser({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  await pageGuard('users.manage');
  const loc = await locale();
  const { error } = await searchParams;
  const roles = await db().all<{ name: string; description: string | null }>('SELECT name, description FROM roles WHERE is_system = 0 ORDER BY name');
  return (
    <>
      <h1>{t(loc, 'Add employee')}</h1>
      {error && <div className="alert error">{error}</div>}
      <form action={addUser} className="form card">
        <label>{t(loc, 'Name')}<input name="name" required /></label>
        <label>{t(loc, 'Email (optional if phone given)')}<input name="email" type="email" /></label>
        <label>{t(loc, 'Mobile (optional if email given)')}<input name="phone" placeholder="07XXXXXXXX" /></label>
        <label>{t(loc, 'Temporary password (at least 8 characters)')}<input name="password" type="password" minLength={8} required /></label>
        <fieldset style={{ border: 0, padding: 0 }}>
          <legend style={{ fontWeight: 500, marginBottom: 6 }}>{t(loc, 'Roles')}</legend>
          <div className="checks">
            {roles.map((r) => (
              <label key={r.name} title={r.description ?? ''}><input type="checkbox" name="roles" value={r.name} /> {r.name}</label>
            ))}
          </div>
        </fieldset>
        <p className="muted" style={{ margin: 0 }}>{t(loc, 'Distributor logins are created from the distributor\'s page.')}</p>
        <button className="btn" type="submit">{t(loc, 'Create user')}</button>
      </form>
    </>
  );
}
