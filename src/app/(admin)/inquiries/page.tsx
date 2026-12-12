import { revalidatePath } from 'next/cache';
import { pageGuard, dbReady, currentUser, locale } from '@/lib/server/context.ts';
import { can } from '@/lib/core/auth.ts';
import { audit } from '@/lib/core/audit.ts';
import { whatsappNumber } from '@/lib/core/settings.ts';
import { t } from '@/lib/i18n.ts';

export const metadata = { title: 'Website inquiries' };

async function setStatus(form: FormData): Promise<void> {
  'use server';
  const user = await currentUser();
  const db = await dbReady();
  if (!user || !(await can(db, user, 'website.inquiries'))) return;
  const id = Number(form.get('id'));
  const status = form.get('status') === 'done' ? 'done' : 'new';
  await db.run('UPDATE inquiries SET status = ? WHERE id = ?', [status, id]);
  await audit(db, user.id, `inquiry.${status}`, 'inquiries', id, null, { status });
  revalidatePath('/inquiries');
}

export default async function Inquiries() {
  await pageGuard('website.inquiries');
  const loc = await locale();
  const rows = await (await dbReady()).all<{ id: number; name: string; phone: string; city: string | null; message: string | null; items: string | null; status: string; created_at: string }>(
    'SELECT id, name, phone, city, message, items, status, created_at FROM inquiries ORDER BY status = \'new\' DESC, id DESC LIMIT 200');
  return (
    <>
      <h1>{t(loc, 'Website inquiries')}</h1>
      {rows.length === 0 && <div className="card"><p className="empty">{t(loc, 'No inquiries yet. Messages from the website contact form appear here.')}</p></div>}
      <div className="list">
        {rows.map((r) => {
          const wa = whatsappNumber(r.phone);
          let product = '';
          try { product = r.items ? (JSON.parse(r.items) as string[]).join(', ') : ''; } catch { product = ''; }
          return (
            <div className="item" key={r.id} style={{ alignItems: 'flex-start' }}>
              <span className="dot" style={{ background: r.status === 'new' ? '#d97706' : '#9aa69f', marginTop: 6 }} />
              <span style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                <b>{r.name} <span className="muted" style={{ fontWeight: 400 }}>· {r.city ?? ''}</span></b>
                <span className="money">{r.phone}</span>
                {product && <span className="muted">{t(loc, 'Product')}: {product}</span>}
                {r.message && <span>{r.message}</span>}
                <span className="muted" style={{ fontSize: 12 }}>{String(r.created_at).slice(0, 16)}</span>
                <span style={{ display: 'flex', gap: 8, marginTop: 6, flexWrap: 'wrap' }}>
                  {wa && <a className="btn small" href={`https://wa.me/${wa}`} target="_blank" rel="noopener">WhatsApp</a>}
                  <a className="btn small secondary" href={`tel:${r.phone.replace(/[^0-9+]/g, '')}`}>{t(loc, 'Call')}</a>
                  <form action={setStatus} className="inline">
                    <input type="hidden" name="id" value={r.id} />
                    <input type="hidden" name="status" value={r.status === 'new' ? 'done' : 'new'} />
                    <button className="btn small secondary" type="submit">{r.status === 'new' ? t(loc, 'Mark as handled') : t(loc, 'Mark as new')}</button>
                  </form>
                </span>
              </span>
            </div>
          );
        })}
      </div>
    </>
  );
}
