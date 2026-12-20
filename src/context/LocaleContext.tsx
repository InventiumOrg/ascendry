'use client';

import { useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

import { LOCALE_COOKIE, type Locale } from '@/lib/locale';

type LocaleContextValue = {
  locale: Locale;
  setLocale: (next: Locale) => void;
};

const LocaleContext = createContext<LocaleContextValue | undefined>(undefined);

/**
 * Holds the language being viewed. Mirrors `CurrencyContext` exactly: the
 * locale arrives as a prop from a Locale Boundary, resolved on the server from
 * the cookie, so the first paint is already in the right language.
 *
 * The choice is written straight to `document.cookie`, same as currency, then
 * `router.refresh()` re-renders the server tree — which is also what tells
 * `next-intl` which message file to hand to `NextIntlClientProvider` next.
 */
export function LocaleProvider({
  children,
  initialLocale,
}: {
  children: ReactNode;
  initialLocale: Locale;
}) {
  const [locale, setLocaleState] = useState<Locale>(initialLocale);
  const router = useRouter();

  const setLocale = useCallback(
    (next: Locale) => {
      setLocaleState(next);
      document.cookie = `${LOCALE_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
      router.refresh();
    },
    [router],
  );

  const value = useMemo<LocaleContextValue>(() => ({ locale, setLocale }), [locale, setLocale]);

  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

export function useLocaleChoice(): LocaleContextValue {
  const found = useContext(LocaleContext);
  if (!found) {
    throw new Error('useLocaleChoice must be used inside a LocaleProvider');
  }
  return found;
}
