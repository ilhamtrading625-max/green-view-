// Serves product pictures from the database. Public for website products; staff can see all.
import { readProductImage } from '@/lib/core/products.ts';
import { currentUser, dbReady } from '@/lib/server/context.ts';

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) return new Response('Not found', { status: 404 });
  const db = await dbReady();
  let img = await readProductImage(db, id, false);
  let isPublic = !!img;
  if (!img) {
    const user = await currentUser();
    if (user && user.user_type !== 'distributor') img = await readProductImage(db, id, true);
    isPublic = false;
  }
  if (!img) return new Response('Not found', { status: 404 });
  const etag = `"${img.sha256}"`;
  const headers = {
    'Content-Type': img.mime,
    ETag: etag,
    'Cache-Control': isPublic ? 'public, max-age=86400' : 'private, max-age=300',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'",
  };
  if (req.headers.get('if-none-match') === etag) return new Response(null, { status: 304, headers });
  return new Response(new Uint8Array(img.data) as unknown as BodyInit, { headers });
}
