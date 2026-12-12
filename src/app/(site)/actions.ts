'use server';
import { redirect } from 'next/navigation';
import { createInquiry } from '@/lib/core/settings.ts';
import { BusinessError } from '@/lib/core/util.ts';
import { dbReady } from '@/lib/server/context.ts';

/** Website inquiry form. A hidden "website" field catches spam bots (people never fill it). */
export async function sendInquiry(form: FormData): Promise<void> {
  const back = String(form.get('back') ?? '/contact');
  const path = back.startsWith('/') && !back.startsWith('//') ? back : '/contact';
  if (String(form.get('website') ?? '') !== '') redirect(`${path}?sent=1#inquiry`);
  try {
    await createInquiry(await dbReady(), {
      name: String(form.get('name') ?? ''),
      phone: String(form.get('phone') ?? ''),
      city: String(form.get('city') ?? ''),
      message: String(form.get('message') ?? ''),
      product: String(form.get('product') ?? '') || undefined,
    });
  } catch (e) {
    if (e instanceof BusinessError) redirect(`${path}?error=${encodeURIComponent(e.message)}#inquiry`);
    throw e;
  }
  redirect(`${path}?sent=1#inquiry`);
}
