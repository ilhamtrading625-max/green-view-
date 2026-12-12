// Shared data for public pages: company details from Settings, safe for visitors.
import { dbReady } from '@/lib/server/context.ts';
import { getSettings, whatsappNumber } from '@/lib/core/settings.ts';

export async function company() {
  const s = await getSettings(await dbReady());
  const wa = whatsappNumber(s.company_whatsapp || s.company_phone || '');
  return {
    name: s.company_name || 'Green View Trading Ltd',
    tagline: s.company_tagline || 'Authorised distributor of Biocos Cosmetics',
    address: s.company_address || '',
    phone: s.company_phone || '',
    email: s.company_email || '',
    about: s.website_about || '',
    whatsapp: wa,
  };
}

export function waLink(number: string | null, text: string): string | null {
  return number ? `https://wa.me/${number}?text=${encodeURIComponent(text)}` : null;
}
