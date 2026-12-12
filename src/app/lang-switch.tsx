'use client';
// Language menu: English, Persian (Dari) and Pashto. Returns to the same page.
import { usePathname } from 'next/navigation';
import { LOCALES, type Locale } from '@/lib/i18n.ts';
import { setLanguage } from './actions.ts';

export function LangSwitch({ current, className }: { current: Locale; className?: string }) {
  const path = usePathname() ?? '/';
  const label = LOCALES.find((l) => l.code === current)?.label ?? 'English';
  return (
    <details className="lang-menu">
      <summary className={className} aria-label="Language">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" /></svg>
        <span>{label}</span>
      </summary>
      <form action={setLanguage} className="lang-list">
        <input type="hidden" name="back" value={path} />
        {LOCALES.map((l) => (
          <button key={l.code} type="submit" name="locale" value={l.code} lang={l.code} className={l.code === current ? 'on' : ''}>
            {l.label}{l.code === current ? ' ✓' : ''}
          </button>
        ))}
      </form>
    </details>
  );
}
