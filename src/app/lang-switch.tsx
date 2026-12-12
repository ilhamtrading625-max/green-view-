'use client';
// English ⇄ Persian switch that returns to the same page.
import { usePathname } from 'next/navigation';
import { setLanguage } from './actions.ts';

export function LangSwitch({ current, className }: { current: 'en' | 'fa'; className?: string }) {
  const path = usePathname() ?? '/';
  const next = current === 'fa' ? 'en' : 'fa';
  return (
    <form action={setLanguage} className="inline">
      <input type="hidden" name="locale" value={next} />
      <input type="hidden" name="back" value={path} />
      <button type="submit" className={className} lang={next} aria-label={next === 'fa' ? 'فارسی' : 'English'}>{next === 'fa' ? 'فارسی' : 'English'}</button>
    </form>
  );
}
