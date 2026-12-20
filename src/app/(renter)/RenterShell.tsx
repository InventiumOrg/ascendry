import Link from 'next/link';
import type { ReactNode } from 'react';

import CurrencyBoundary from '@/components/common/CurrencyBoundary';

/**
 * The frame around a signed-in renter's own pages.
 *
 * Not the operator shell, and that is the point of issue #2. A renter has no
 * fleet, no stations, no staff and no revenue, so a sidebar of nineteen
 * operator screens is nineteen dead ends. They have one thing — their rentals —
 * and two onward moves: find a shop, or run one.
 *
 * It mirrors `StorefrontChrome` rather than `AdminShell`: same white paper on
 * the grey ground, same flat header, no sidebar. A renter crossing from a
 * storefront to their own rentals should not feel they changed product.
 */
export function RenterShell({ children }: { children: ReactNode }) {
  return (
    <CurrencyBoundary>
      <div className="min-h-screen bg-gray-50 dark:bg-gray-950">
        <header className="border-b border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900">
          <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
            <Link href="/account/rentals" className="min-w-0">
              <span className="block text-theme-xl font-bold tracking-tight text-gray-900 dark:text-white">
                Ascendry
              </span>
              <span className="label-cap">Your rentals</span>
            </Link>
            <nav className="flex items-center gap-4">
              <Link
                href="/r"
                className="btn-label text-gray-600 hover:underline dark:text-gray-300"
              >
                Find a booking
              </Link>
              <Link
                href="/start"
                className="btn-label border border-gray-300 px-4 py-2.5 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-white/5"
              >
                Rent out your own
              </Link>
            </nav>
          </div>
        </header>

        <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6 sm:py-8">{children}</main>
      </div>
    </CurrencyBoundary>
  );
}

export default RenterShell;
