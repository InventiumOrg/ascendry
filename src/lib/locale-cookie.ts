/**
 * The reader's language choice, read on the server.
 *
 * It lives in a cookie rather than `localStorage` for the same reason
 * `currency-cookie.ts` does: the screens that show text are Server Components,
 * and a choice the server cannot see would render the page in English first
 * and correct itself after hydration.
 *
 * Server-only: it reads `next/headers`. The client writes the cookie from
 * `LocaleContext`.
 */

import { cookies } from 'next/headers';

import { DEFAULT_LOCALE, isLocale, LOCALE_COOKIE, type Locale } from './locale';

export async function readLocale(): Promise<Locale> {
  const store = await cookies();
  const value = store.get(LOCALE_COOKIE)?.value;
  return isLocale(value) ? value : DEFAULT_LOCALE;
}
