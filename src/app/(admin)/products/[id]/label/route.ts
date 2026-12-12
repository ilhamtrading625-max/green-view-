// Printable barcode label sheet (A4, 3 columns). Staff with print permission only.
import { barcodeSvg, isValidEan13 } from '@/lib/core/products.ts';
import { can } from '@/lib/core/auth.ts';
import { currentUser, dbReady } from '@/lib/server/context.ts';

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  const db = await dbReady();
  if (!user || user.user_type === 'distributor' || !(await can(db, user, 'products.print'))) return new Response('Not allowed', { status: 403 });
  const id = Number((await params).id);
  const p = await db.one<{ name: string; sku: string; retail_price: string; barcode: string | null }>(
    `SELECT p.name, p.sku, p.retail_price, (SELECT b.barcode FROM product_barcodes b WHERE b.product_id = p.id AND b.is_primary = 1 LIMIT 1) AS barcode
       FROM products p WHERE p.id = ?`, [id]);
  if (!p || !p.barcode || !isValidEan13(p.barcode)) return new Response('No printable barcode for this product', { status: 404 });
  const count = Math.max(1, Math.min(60, Number(new URL(req.url).searchParams.get('n') ?? 24) || 24));
  const svg = barcodeSvg(p.barcode, p.name);
  const esc = (s: string) => s.replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c]!);
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>Labels · ${esc(p.sku)}</title>
<style>@page{size:A4;margin:10mm}body{margin:0;font-family:sans-serif}.bar{display:flex;gap:8px;align-items:center;padding:10px}
.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:4mm}.l{border:1px dashed #bbb;padding:2mm;text-align:center}.l svg{width:100%;height:auto}
@media print{.bar{display:none}.l{border-color:#eee}}</style></head><body>
<div class="bar"><button onclick="print()">Print</button><form><label>Labels <input name="n" type="number" min="1" max="60" value="${count}"></label> <button>Update</button></form></div>
<div class="grid">${Array.from({ length: count }, () => `<div class="l">${svg}</div>`).join('')}</div></body></html>`;
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
}
