import { NextIntlClientProvider } from 'next-intl';
import { getMessages } from 'next-intl/server';
import type { ReactNode } from 'react';

import { LocaleProvider } from '@/context/LocaleContext';
import { readLocale } from '@/lib/locale-cookie';

/**
 * Resolves the language for a surface outside the signed-in shell.
 *
 * Mirrors `CurrencyBoundary`: the storefront, a guest's own booking page and
 * the two public marketing pages sit outside `(admin)/layout.tsx`, which
 * resolves language for every signed-in screen, so they need the same value
 * resolved the same way here.
 *
 * Still not in the root layout, for the reason `CurrencyBoundary` gives: the
 * sign-in and sign-up screens would then read a cookie for a preference they do
 * not show. Every page that mounts this one was already dynamic before it did —
 * each reads the session or the database on its own.
 */
export async function LocaleBoundary({ children }: { children: ReactNode }) {
  const [locale, messages] = await Promise.all([readLocale(), getMessages()]);

  return (
    <NextIntlClientProvider locale={locale} messages={messages}>
      <LocaleProvider initialLocale={locale}>{children}</LocaleProvider>
    </NextIntlClientProvider>
  );
}

export default LocaleBoundary;
