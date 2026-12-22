import { NextIntlClientProvider } from 'next-intl';
import { getMessages } from 'next-intl/server';
import type { ReactNode } from 'react';

import { LocaleProvider } from '@/context/LocaleContext';
import { readLocale } from '@/lib/locale-cookie';

/**
 * Resolves the language for a surface outside the signed-in shell.
 *
 * Mirrors `CurrencyBoundary`: the storefront and a guest's own booking page
 * sit outside `(admin)/layout.tsx`, which resolves language for every
 * signed-in screen, so they need the same value resolved the same way here.
 *
 * Also not in the root layout, for the reason `CurrencyBoundary` gives: that
 * would opt the landing and pricing pages out of static rendering for a
 * preference neither currently shows. Those two pages stay English-only until
 * a follow-up gives them the same boundary.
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
