/**
 * Resolves which language a request renders in.
 *
 * There is no `/en` or `/vi` URL segment — the locale comes from the same
 * cookie `readLocale()` reads, so this and the two Locale Boundaries below
 * (`AdminLayout`, `LocaleBoundary`) always agree with each other.
 */

import { getRequestConfig } from 'next-intl/server';

import { readLocale } from '@/lib/locale-cookie';

export default getRequestConfig(async () => {
  const locale = await readLocale();

  return {
    locale,
    messages: (await import(`../../messages/${locale}.json`)).default,
  };
});
