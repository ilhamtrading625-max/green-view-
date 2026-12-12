// Product pictures from the official Biocos website (biocospk.com, a Shopify store), used with Biocos' permission.
// The server looks up each product's page JSON, takes its main picture and saves it like an uploaded one.
import type { Db } from '../db/types.ts';
import { requirePermission, type User } from './auth.ts';
import { saveProductImage } from './products.ts';
import { update } from '../db/types.ts';
import { audit } from './audit.ts';
import { nowLocal } from './util.ts';

export const BIOCOS_SITE = 'https://www.biocospk.com';

/** Our product name → product handle on biocospk.com (checked by hand). Names not listed have no match there. */
export const BIOCOS_HANDLES: Record<string, string> = {
  'ALOEVERA GEL': 'aloe-vera-gel',
  'ANTI ACNE CREAM': 'anti-acne-cream',
  'ANTI MARKS CREAM': 'anti-mark-cream',
  'ARBUTIN 3% CREAM 50G': 'arbutin-3-beauty-cream',
  'BIO GOLD BEAUTY CREAM 4IN1': 'biogold-beauty-cream',
  'BIO GOLD BEAUTY CREAM AFRICA': 'biogold-beauty-cream-africa-24k-gold-flakes-for-radiance-fine-line-wrinkle-reduction-illuminating-youthful-glow-with-herbal-extracts-sunscreen-kojic-acid-16gm',
  'BIOCOS BEAUTY CREAM 5IN1': '5-in-1-beauty-cream-anti-aging-brightening-and-deep-hydrating-formula-enriched-with-arbutin-vitamin-e-b5-kojic-acid-glutathione-serum-and-beauty-soap-26gm',
  'BIOCOS BELLE VISAGE VITAMIN C CREAM': 'vitamin-c-cream-serum',
  'BIOCOS FORMULA PACK 3IN1': 'beauty-cream-3-in-1-pack-brightening-hydrating-nourishing-face-cream-with-arbutin-vitamin-e-kojic-acid-licorice-extract-perfect-for-glowing-skin-16gm',
  'BIOCOS PLUMP UP CREAM': 'plump-up-cream-skin-plumping-with-hyaluronic-acid-shea-butter-restores-elasticity-moisturizes-reduces-fine-lines-wrinkles-for-youthful-firm-skin-44g',
  'BIOCOS STRETCH MARK CREAM': 'strech-marks-cream',
  'BIOCOS WHITENING SERUM 5ML': 'serum-whitening',
  'BODY LOTION 200ML GREEN': 'aloe-soothing-lotion-500ml',
  'BODY LOTION 500ML WHITENING': 'whitening-body-lotion-500ml',
  'BODY WASH 500ML ALOEVERA': 'whitening-body-wash-deep-hydration-soothes-sensitive-skin-with-aloe-vera-tocopherol-for-smooth-nourished-skin-500ml',
  'BODY WASH 500ML COCOA SHEA': 'whitening-body-wash-deep-moisturization-soft-skin-with-cocoa-butter-shea-butter-nourishes-rough-dry-skin-all-day-freshness-500ml',
  'BODY WASH 500ML HONEY': 'whitening-body-wash-softens-nourishes-skin-with-honey-almond-extracts-hyaluronic-acid-gentle-cleansing-for-dry-damaged-skin-500ml',
  'BODY WASH 500ML ROSE': 'whitening-body-wash-nourishes-refreshes-skin-with-rose-extract-glycerin-long-lasting-fragrance-for-glowing-skin-oily-skin-500ml',
  'DARK SPOTS CORRECTING CREAM 50G': 'dark-spot-correcting-cream',
  'DR LAILA BEAUTY WHITENING CREAM 5D': 'dr-laila-beauty-pack-5-in1',
  'FACEWASH MOUSSE ALOEVERA': 'facewash-mousse-aloe-vera',
  'FACEWASH MOUSSE HYALURONIC ACID': 'facewash-mousse-hyaluronic',
  'FACEWASH MOUSSE VITAMIN C': 'facewash-mousse-vitamin-c',
  'GLUTATHIONE ADVANCE RICH FORMULA 40G': 'glutathione-24k-gold',
  'GLUTATHIONE ADVANCE RICH FORMULA 50G': 'glutathione-24k-gold',
  'HAIR COLOUR TUBE NO 1': 'hair-color',
  'HAIR COLOUR TUBE NO 2': 'hair-color',
  'HAIR COLOUR TUBE NO 3': 'hair-color',
  'HAIR COLOUR TUBE NO 4': 'hair-color',
  'HAIR REMOVAL CREAM ALOEVERA': 'hair-removing-cream-aloe-vera',
  'HAIR REMOVAL CREAM LEMON': 'hair-removing-cream-lemon',
  'HAIR REMOVAL CREAM ROSE': 'hair-removing-cream-rose',
  'HAIR THICK OIL C1 150ML': 'hair-thick-ayurvedic-hair-oil',
  'HAND & FEET SCRUB 50G': 'hand-and-feet-scrub',
  'HIPPX ENLARGMENT CREAM': 'hippx-enlargement-cream-buttocks-lifting-firming-reduces-sagging-with-shea-butter-hyaluronic-acid-almond-oil-enhances-fullness-smoothness-44gm',
  'KOJIC ACID CREAM 50G': 'koji-acid-cream',
  'LARGE BEAUTY SOAP': 'beauty-soap-large',
  'LIFT UP BREAST ENLARGEMENT CREAM': 'lift-up-brest-enlargement-cream',
  'MULTI SERUM ALOEVERA': 'aloevera-serum',
  'MULTI SERUM HYALURONIC ACID': 'hyaluronic-acid-serum',
  'MULTI SERUM VITAMIN C': 'vitamin-c-serum',
  'NEEM SOAP': 'neem-soap',
  'NO TACHE CREAM 50G': 'no-tache-cream',
  'NOOR JAHAN CREAM': 'noor-jahan-gold-cream-lightens-dark-circles-reduces-wrinkles-freckles-brightens-skin-with-kojic-acid-aloe-vera-avocado-vitamin-a-paraben-free-16gm',
  'NOOR JAHAN GOLD CREAM': 'noor-jahan-gold-cream-lightens-dark-circles-reduces-wrinkles-freckles-brightens-skin-with-kojic-acid-aloe-vera-avocado-vitamin-a-paraben-free-16gm',
  'ROSE WATER': 'organic-rose-water',
  'SMALL BEAUTY SOAP': 'beauty-soap-small',
  'SMALL FORMULA PACK': 'beauty-formula-pack-small',
  'UBTAN CREAM': 'ubtan-cream',
  'URGENT WHITENING FACEWASH': 'urgent-whitening-face-wash',
  'WHITENING CREAM SENSITIVE AREAS 50G': 'whitening-cream',
  'WHITENING SERUM PARLOR PACK': 'whitening-serum-parlor-pack',
};

type Fetcher = (url: string, init?: { signal?: AbortSignal; headers?: Record<string, string> }) => Promise<{ ok: boolean; status: number; json(): Promise<any>; arrayBuffer(): Promise<ArrayBuffer> }>;

export interface PictureResult { done: string[]; skipped: string[]; noMatch: string[]; failed: Array<{ name: string; reason: string }>; descriptions: number }

/** Biocos page HTML → plain text with paragraph and list breaks (no links, scripts or styles). */
export function htmlToText(html: string): string {
  const ent: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', hellip: '…', bull: '•' };
  return html
    .replace(/<(script|style|iframe)[\s\S]*?<\/\1>/gi, '')
    .replace(/<li[^>]*>/gi, '\n• ')
    .replace(/<br\s*\/?>(?!\n)/gi, '\n')
    .replace(/<\/(p|div|h[1-6]|ul|ol|tr|table)>/gi, '\n\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, (m, e: string) => {
      if (e[0] === '#') { const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return Number.isFinite(n) ? String.fromCodePoint(n) : m; }
      return ent[e.toLowerCase()] ?? m;
    })
    .replace(/[ \t\u00a0]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, 4000);
}

/** A plain JPEG of a sensible size (also turns animated pictures into one still picture). */
function pictureUrl(src: string, width: number): string {
  const u = new URL(src.startsWith('//') ? `https:${src}` : src);
  u.searchParams.set('width', String(width));
  u.searchParams.set('format', 'jpg');
  return u.toString();
}

/** Fetch pictures for products. By default only products without a picture are filled; nothing is ever deleted. */
export async function fetchBiocosPictures(db: Db, actor: User, opts: { replace?: boolean; fetcher?: Fetcher } = {}): Promise<PictureResult> {
  await requirePermission(db, actor, 'products.edit');
  const get: Fetcher = opts.fetcher ?? (globalThis.fetch as unknown as Fetcher);
  const products = await db.all<{ id: number; name: string; description: string | null; has: number | null }>(
    `SELECT p.id, p.name, p.description, (SELECT MAX(i.id) FROM product_images i WHERE i.product_id = p.id AND i.is_primary = 1) AS has FROM products p WHERE p.status = 'active' ORDER BY p.name`);
  const res: PictureResult = { done: [], skipped: [], noMatch: [], failed: [], descriptions: 0 };
  const srcCache = new Map<string, Promise<string[]>>();
  const bodyCache = new Map<string, string>();
  const bytesCache = new Map<string, Promise<Uint8Array>>();
  const headers = { 'User-Agent': 'GreenViewERP/1.0 (authorised Biocos distributor)' };

  // The whole product list of the shop, read once and only if needed.
  let listing: Promise<any[]> | null = null;
  const catalogue = () => {
    listing ??= (async () => {
      const all: any[] = [];
      for (let page = 1; page <= 5; page++) {
        const r = await get(`${BIOCOS_SITE}/products.json?limit=250&page=${page}`, { signal: AbortSignal.timeout(30000), headers });
        if (!r.ok) break;
        const items = ((await r.json())?.products ?? []) as any[];
        all.push(...items);
        if (items.length < 250) break;
      }
      return all;
    })();
    return listing;
  };

  // All pictures of a product page, best first, each at two sizes.
  const srcFor = (handle: string) => {
    if (!srcCache.has(handle)) {
      srcCache.set(handle, (async () => {
        const r = await get(`${BIOCOS_SITE}/products/${encodeURIComponent(handle)}.json`, { signal: AbortSignal.timeout(20000), headers });
        let j: any;
        if (r.ok) j = await r.json();
        else {
          // Some products have no page of their own but are in the shop's product list.
          const found = (await catalogue()).find((x: any) => x?.handle === handle);
          if (!found) throw new Error(`Biocos page not found (${r.status})`);
          j = { product: found };
        }
        const srcs = [j?.product?.image?.src, ...((j?.product?.images ?? []) as Array<{ src?: string }>).map((i) => i?.src)]
          .filter((x): x is string => typeof x === 'string' && x.length > 0);
        if (typeof j?.product?.body_html === 'string') bodyCache.set(handle, htmlToText(j.product.body_html));
        const uniq = [...new Set(srcs)].slice(0, 4);
        if (!uniq.length) throw new Error('no picture on the Biocos page');
        return uniq.flatMap((x) => [pictureUrl(x, 900), pictureUrl(x, 600)]);
      })());
    }
    return srcCache.get(handle)!;
  };
  const bytesFor = (url: string) => {
    if (!bytesCache.has(url)) {
      bytesCache.set(url, (async () => {
        const r = await get(url, { signal: AbortSignal.timeout(30000), headers: { ...headers, Accept: 'image/jpeg,image/png,image/webp' } });
        if (!r.ok) throw new Error(`picture download failed (${r.status})`);
        return new Uint8Array(await r.arrayBuffer());
      })());
    }
    return bytesCache.get(url)!;
  };
  /** Try each candidate until one downloads and passes the picture checks. */
  const firstGood = async (handle: string, productId: number): Promise<void> => {
    let last: unknown = new Error('no picture');
    for (const url of await srcFor(handle)) {
      try {
        await saveProductImage(db, actor, productId, await bytesFor(url));
        return;
      } catch (e) {
        last = e;
      }
    }
    throw last;
  };

  const needsPic = (p: { has: number | null }) => !p.has || !!opts.replace;
  const needsText = (p: { description: string | null }) => !p.description?.trim();
  const todo = products.filter((p) => {
    if (!BIOCOS_HANDLES[p.name.toUpperCase()]) { if (needsPic(p)) res.noMatch.push(p.name); return false; }
    if (!needsPic(p)) res.skipped.push(p.name);
    return needsPic(p) || needsText(p);
  });
  // Look up the product pages a few at a time (quick but gentle on the Biocos website); save one by one.
  for (let i = 0; i < todo.length; i += 4) {
    const batch = todo.slice(i, i + 4);
    await Promise.allSettled(batch.map((p) => srcFor(BIOCOS_HANDLES[p.name.toUpperCase()])));
    for (const p of batch) {
      const handle = BIOCOS_HANDLES[p.name.toUpperCase()];
      if (needsPic(p)) {
        try {
          await firstGood(handle, p.id);
          res.done.push(p.name);
        } catch (e) {
          res.failed.push({ name: p.name, reason: e instanceof Error ? e.message : String(e) });
        }
      }
      const text = bodyCache.get(handle);
      if (needsText(p) && text) {
        await update(db, 'products', { description: text, updated_at: nowLocal() }, 'id = ?', [p.id]);
        await audit(db, actor.id, 'product.description_from_biocos', 'products', p.id, null, { handle });
        res.descriptions++;
      }
    }
  }
  return res;
}
