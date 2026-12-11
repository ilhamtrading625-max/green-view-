import { notFound, redirect } from 'next/navigation';
import { pageGuard, db } from '@/lib/server/context.ts';
import { permissionsFor } from '@/lib/core/auth.ts';
import { resetPassword, saveAccess, toggleStatus } from '../actions.ts';

export const metadata = { title: 'User' };

export default async function UserPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string; ok?: string }> }) {
  const { user: me, perms: myPerms } = await pageGuard();
  const id = Number((await params).id);
  const manage = me.user_type === 'owner' || myPerms.has('users.manage');
  if (!manage && id !== me.id) redirect('/no-access');
  const { error, ok } = await searchParams;
  const d = db();
  const u = await d.one<{ id: number; name: string; email: string | null; phone: string | null; user_type: string; status: string }>(
    'SELECT id, name, email, phone, user_type, status FROM users WHERE id = ?', [id]);
  if (!u) notFound();

  const roles = await d.all<{ id: number; name: string; is_system: number }>('SELECT id, name, is_system FROM roles ORDER BY name');
  const mine = new Set((await d.all<{ name: string }>('SELECT r.name FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = ?', [id])).map((r) => r.name));
  const overrides = new Map((await d.all<{ name: string; effect: string }>(
    'SELECT p.name, up.effect FROM user_permissions up JOIN permissions p ON p.id = up.permission_id WHERE up.user_id = ?', [id])).map((r) => [r.name, r.effect]));
  const effective = await permissionsFor(d, id);
  const allPerms = await d.all<{ name: string; module: string; action: string; label: string; is_sensitive: number }>(
    "SELECT name, module, action, label, is_sensitive FROM permissions WHERE module <> 'portal' ORDER BY module, id");
  const modules = [...new Set(allPerms.map((p) => p.module))];
  const editable = manage && u.user_type === 'employee' && (me.user_type === 'owner' || me.id !== id);

  return (
    <>
      <h1>{u.name}</h1>
      {error && <div className="alert error">{error}</div>}
      {ok && <div className="alert ok">{ok}</div>}
      <div className="card" style={{ marginBottom: 16 }}>
        <div>{u.email} {u.phone && `· ${u.phone}`}</div>
        <div className="muted">Type: {u.user_type} · Status: {u.status}</div>
        {manage && u.user_type !== 'owner' && (
          <form action={toggleStatus} style={{ marginTop: 10 }}>
            <input type="hidden" name="user_id" value={u.id} />
            <input type="hidden" name="status" value={u.status === 'active' ? 'suspended' : 'active'} />
            <button className={`btn small ${u.status === 'active' ? 'danger' : ''}`} type="submit">{u.status === 'active' ? 'Suspend account' : 'Re-activate account'}</button>
          </form>
        )}
      </div>

      {u.user_type === 'owner' && <div className="alert ok">The owner always has full access to everything.</div>}

      {editable && (
        <form action={saveAccess} className="card">
          <input type="hidden" name="user_id" value={u.id} />
          <h2 style={{ marginTop: 0 }}>Roles</h2>
          <div className="checks">
            {roles.filter((r) => !r.is_system).map((r) => (
              <label key={r.id}><input type="checkbox" name="roles" value={r.name} defaultChecked={mine.has(r.name)} /> {r.name}</label>
            ))}
          </div>
          <h2>Individual permissions</h2>
          <p className="muted">"From role" follows the roles above. Choose Allow or Deny to override for this person only. Red items are sensitive.</p>
          <div className="table-wrap">
            <table className="perm-table">
              <thead><tr><th>Module</th><th>Permission</th><th>Setting</th><th>Result</th></tr></thead>
              <tbody>
                {modules.flatMap((m) => allPerms.filter((p) => p.module === m).map((p, i) => (
                  <tr key={p.name}>
                    <td>{i === 0 ? m : ''}</td>
                    <td>{p.action.replace(/_/g, ' ')} {p.is_sensitive ? <span className="sensitive">sensitive</span> : null}</td>
                    <td>
                      <select name={`perm:${p.name}`} defaultValue={overrides.get(p.name) ?? ''}>
                        <option value="">From role</option>
                        <option value="allow">Allow</option>
                        <option value="deny">Deny</option>
                      </select>
                    </td>
                    <td>{effective.has(p.name) ? <span className="badge">Yes</span> : <span className="muted">No</span>}</td>
                  </tr>
                )))}
              </tbody>
            </table>
          </div>
          <p><button className="btn" type="submit">Save access</button></p>
        </form>
      )}

      {(manage || me.id === id) && (me.user_type === 'owner' || u.user_type !== 'owner') && (
        <form action={resetPassword} className="form card" style={{ marginTop: 16 }}>
          <h2 style={{ marginTop: 0 }}>{me.id === id ? 'Change my password' : 'Set a new password'}</h2>
          <input type="hidden" name="user_id" value={u.id} />
          <label>New password (at least 8 characters)<input name="password" type="password" minLength={8} required /></label>
          <button className="btn secondary" type="submit">Change password</button>
        </form>
      )}
    </>
  );
}
