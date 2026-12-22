/**
 * Language: one reader preference, read the same way currency is.
 *
 * This mirrors `currency.ts` on purpose — same cookie mechanism, same
 * server-reads-first reasoning — because the problem is identical: a Server
 * Component needs the reader's choice before the first paint, or the page
 * renders once in the wrong language and flips after hydration.
 *
 * Message strings live in `messages/en.json` and `messages/vi.json`, loaded by
 * `src/i18n/request.ts`. Nothing in this file touches a string a reader sees.
 */

export type Locale = 'en' | 'vi';

export const LOCALES: Locale[] = ['en', 'vi'];

/** The cookie the reader's choice lives in, so the server renders it directly. */
export const LOCALE_COOKIE = 'ascendry-locale';

export const DEFAULT_LOCALE: Locale = 'en';

export function isLocale(value: unknown): value is Locale {
  return value === 'en' || value === 'vi';
}
