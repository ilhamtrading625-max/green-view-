import { notFound, redirect } from 'next/navigation';
import { pageGuard, db, locale } from '@/lib/server/context.ts';
import { t } from '@/lib/i18n.ts';
import { permissionsFor } from '@/lib/core/auth.ts';
import { resetPassword, saveAccess, toggleStatus } from '../actions.ts';

export const metadata = { title: 'User' };

export default async function UserPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string; ok?: string }> }) {
  const { user: me, perms: myPerms } = await pageGuard();
  const id = Number((await params).id);
  const loc = await locale();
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
        <div className="muted">{t(loc, 'Type')}: {u.user_type} · {t(loc, 'Status')}: {u.status}</div>
        {manage && u.user_type !== 'owner' && (
          <form action={toggleStatus} style={{ marginTop: 10 }}>
            <input type="hidden" name="user_id" value={u.id} />
            <input type="hidden" name="status" value={u.status === 'active' ? 'suspended' : 'active'} />
            <button className={`btn small ${u.status === 'active' ? 'danger' : ''}`} type="submit">{t(loc, u.status === 'active' ? 'Suspend account' : 'Re-activate account')}</button>
          </form>
        )}
      </div>

      {u.user_type === 'owner' && <div className="alert ok">{t(loc, 'The owner always has full access to everything.')}</div>}

      {editable && (
        <form action={saveAccess} className="card">
          <input type="hidden" name="user_id" value={u.id} />
          <h2 style={{ marginTop: 0 }}>{t(loc, 'Roles')}</h2>
          <div className="checks">
            {roles.filter((r) => !r.is_system).map((r) => (
              <label key={r.id}><input type="checkbox" name="roles" value={r.name} defaultChecked={mine.has(r.name)} /> {r.name}</label>
            ))}
          </div>
          <h2>{t(loc, 'Individual permissions')}</h2>
          <p className="muted">{t(loc, '"From role" follows the roles above. Choose Allow or Deny to override for this person only. Red items are sensitive.')}</p>
          <div className="table-wrap">
            <table className="perm-table">
              <thead><tr><th>{t(loc, 'Module')}</th><th>{t(loc, 'Permission')}</th><th>{t(loc, 'Setting')}</th><th>{t(loc, 'Result')}</th></tr></thead>
              <tbody>
                {modules.flatMap((m) => allPerms.filter((p) => p.module === m).map((p, i) => (
                  <tr key={p.name}>
                    <td>{i === 0 ? m : ''}</td>
                    <td>{p.action.replace(/_/g, ' ')} {p.is_sensitive ? <span className="sensitive">{t(loc, 'sensitive')}</span> : null}</td>
                    <td>
                      <select name={`perm:${p.name}`} defaultValue={overrides.get(p.name) ?? ''}>
                        <option value="">{t(loc, 'From role')}</option>
                        <option value="allow">{t(loc, 'Allow')}</option>
                        <option value="deny">{t(loc, 'Deny')}</option>
                      </select>
                    </td>
                    <td>{effective.has(p.name) ? <span className="badge">{t(loc, 'Yes')}</span> : <span className="muted">{t(loc, 'No')}</span>}</td>
                  </tr>
                )))}
              </tbody>
            </table>
          </div>
          <p><button className="btn" type="submit">{t(loc, 'Save access')}</button></p>
        </form>
      )}

      {(manage || me.id === id) && (me.user_type === 'owner' || u.user_type !== 'owner') && (
        <form action={resetPassword} className="form card" style={{ marginTop: 16 }}>
          <h2 style={{ marginTop: 0 }}>{t(loc, me.id === id ? 'Change my password' : 'Set a new password')}</h2>
          <input type="hidden" name="user_id" value={u.id} />
          <label>{t(loc, 'New password (at least 8 characters)')}<input name="password" type="password" minLength={8} required /></label>
          <button className="btn secondary" type="submit">{t(loc, 'Change password')}</button>
        </form>
      )}
    </>
  );
}
