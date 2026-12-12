import Link from 'next/link';
import { pageGuard, db, locale } from '@/lib/server/context.ts';
import { t } from '@/lib/i18n.ts';

export const metadata = { title: 'Users' };

export default async function UsersPage() {
  const { user, perms } = await pageGuard('users.view');
  const loc = await locale();
  const rows = await db().all<{ id: number; name: string; email: string | null; phone: string | null; user_type: string; status: string; last_login_at: string | null; roles: string | null }>(
    `SELECT u.id, u.name, u.email, u.phone, u.user_type, u.status, u.last_login_at,
            (SELECT GROUP_CONCAT(r.name) FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = u.id) AS roles
       FROM users u ORDER BY u.user_type = 'owner' DESC, u.name`);
  const manage = user.user_type === 'owner' || perms.has('users.manage');
  return (
    <>
      <div className="top"><h1 style={{ margin: 0 }}>{t(loc, 'Users')}</h1>{manage && <Link className="btn" href="/users/new">{t(loc, 'Add user')}</Link>}</div>
      <div className="table-wrap">
        <table>
          <thead><tr><th>{t(loc, 'Name')}</th><th>{t(loc, 'Email')} / {t(loc, 'Phone')}</th><th>{t(loc, 'Roles')}</th><th>{t(loc, 'Status')}</th><th>{t(loc, 'Last login')}</th><th></th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>{r.name}<div className="muted" style={{ fontSize: 12 }}>{r.user_type}</div></td>
                <td>{r.email}<div>{r.phone}</div></td>
                <td>{r.user_type === 'owner' ? t(loc, 'Full access') : (r.roles ?? '—').split(',').join(', ')}</td>
                <td><span className={`badge ${r.status === 'active' ? '' : 'off'}`}>{t(loc, r.status === 'active' ? 'Active' : 'Suspended')}</span></td>
                <td>{r.last_login_at ? String(r.last_login_at).slice(0, 16) : '—'}</td>
                <td>{(manage || r.id === user.id) && <Link href={`/users/${r.id}`}>{t(loc, 'Open')}</Link>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
