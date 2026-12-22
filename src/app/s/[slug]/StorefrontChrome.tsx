import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import type { ReactNode } from 'react';

import CurrencyBoundary from '@/components/common/CurrencyBoundary';
import LanguageToggleButton from '@/components/common/LanguageToggleButton';
import LocaleBoundary from '@/components/common/LocaleBoundary';

/**
 * The frame around a public storefront.
 *
 * Deliberately plain and deliberately not the operator shell: a customer is not
 * signing in, has no sidebar to navigate and needs exactly two things from the
 * header — whose shop this is, and how to find a booking they have already
 * made.
 */
export async function StorefrontChrome({
  tenantName,
  slug,
  children,
}: {
  tenantName: string;
  slug: string;
  children: ReactNode;
}) {
  const t = await getTranslations('storefront');

  return (
    <LocaleBoundary>
      <CurrencyBoundary>
        <div className="min-h-screen bg-gray-50 dark:bg-gray-950">
        <header className="border-b border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900">
          <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
            <Link href={`/s/${slug}`} className="min-w-0">
              <span className="block text-theme-xl font-bold tracking-tight text-gray-900 dark:text-white">
                {tenantName}
              </span>
              <span className="label-cap">{t('tagline')}</span>
            </Link>
            <nav className="flex items-center gap-4">
              <LanguageToggleButton />
              <Link
                href="/r"
                className="btn-label text-gray-600 hover:underline dark:text-gray-300"
              >
                {t('findBooking')}
              </Link>
              <Link
                href={`/s/${slug}`}
                className="btn-label border border-gray-300 px-4 py-2.5 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-white/5"
              >
                {t('whatsFree')}
              </Link>
            </nav>
          </div>
        </header>

        <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6 sm:py-8">{children}</main>

        <footer className="mx-auto max-w-5xl px-4 pb-10 sm:px-6">
          <p className="max-w-prose text-theme-xs text-gray-500 dark:text-gray-400">
            {t('footerNote')}
          </p>
        </footer>
        </div>
      </CurrencyBoundary>
    </LocaleBoundary>
  );
}

export default StorefrontChrome;
