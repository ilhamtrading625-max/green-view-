import { pageGuard, db, locale } from '@/lib/server/context.ts';
import { t } from '@/lib/i18n.ts';

export const metadata = { title: 'Activity log' };

export default async function ActivityPage({ searchParams }: { searchParams: Promise<{ page?: string; user?: string }> }) {
  await pageGuard('activity.view');
  const loc = await locale();
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page ?? 1));
  const per = 50;
  const userId = Number(sp.user ?? 0);
  const where = userId ? 'WHERE a.user_id = ?' : '';
  const params = userId ? [userId] : [];
  const rows = await db().all<{ id: number; created_at: string; name: string | null; action: string; subject_type: string | null; subject_id: number | null; new_values: string | null }>(
    `SELECT a.id, a.created_at, u.name, a.action, a.subject_type, a.subject_id, a.new_values
       FROM activity_log a LEFT JOIN users u ON u.id = a.user_id ${where}
      ORDER BY a.id DESC LIMIT ${per + 1} OFFSET ${(page - 1) * per}`, params);
  const logins = await db().all<{ created_at: string; login: string; ip_address: string; success: number; reason: string | null }>(
    'SELECT created_at, login, ip_address, success, reason FROM login_logs ORDER BY id DESC LIMIT 20');
  const users = await db().all<{ id: number; name: string }>('SELECT id, name FROM users ORDER BY name');
  return (
    <>
      <h1>{t(loc, 'Activity log')}</h1>
      <form className="top" method="get">
        <select name="user" defaultValue={userId || ''} style={{ maxWidth: 260 }}>
          <option value="">{t(loc, 'All users')}</option>
          {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
        </select>
        <button className="btn small" type="submit">{t(loc, 'Filter')}</button>
      </form>
      <div className="table-wrap">
        <table>
          <thead><tr><th>{t(loc, 'Time (Kabul)')}</th><th>{t(loc, 'User')}</th><th>{t(loc, 'Action')}</th><th>{t(loc, 'Record')}</th><th>{t(loc, 'Details')}</th></tr></thead>
          <tbody>
            {rows.slice(0, per).map((r) => (
              <tr key={r.id}>
                <td>{String(r.created_at).slice(0, 19)}</td>
                <td>{r.name ?? t(loc, 'System')}</td>
                <td>{r.action}</td>
                <td>{r.subject_type ? `${r.subject_type} #${r.subject_id ?? ''}` : ''}</td>
                <td style={{ maxWidth: 420, wordBreak: 'break-word', fontSize: 12 }} className="muted">{r.new_values?.slice(0, 300)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>
        {page > 1 && <a href={`?page=${page - 1}${userId ? `&user=${userId}` : ''}`}>{t(loc, '← Newer')}</a>}{' '}
        {rows.length > per && <a href={`?page=${page + 1}${userId ? `&user=${userId}` : ''}`}>{t(loc, 'Older →')}</a>}
      </p>
      <h2>{t(loc, 'Recent sign-in attempts')}</h2>
      <div className="table-wrap">
        <table>
          <thead><tr><th>{t(loc, 'Time')}</th><th>{t(loc, 'Login')}</th><th>IP</th><th>{t(loc, 'Result')}</th></tr></thead>
          <tbody>
            {logins.map((l, i) => (
              <tr key={i}><td>{String(l.created_at).slice(0, 19)}</td><td>{l.login}</td><td>{l.ip_address}</td>
                <td>{Number(l.success) ? <span className="badge">OK</span> : <span className="badge off">{l.reason}</span>}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
