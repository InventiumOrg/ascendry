import { getTranslations } from 'next-intl/server';
import type { Metadata } from 'next';

import { Panel } from '@/components/common/Panel';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('findBooking');
  return {
    title: t('metaTitle'),
    robots: { index: false, follow: false },
  };
}

/**
 * The booking finder.
 *
 * A plain GET form, which is the whole point: the reference *is* the address, so
 * typing it in and navigating to it are the same act. There is nothing to look
 * up and nothing to get wrong, and a bookmarked result keeps working.
 *
 * Reading the language cookie makes this render per request where it used to be
 * static. That is the price of the page being legible to the renter it is for,
 * and it is a six-character form behind `noindex` — nothing here was worth
 * caching.
 */
export default async function FindBookingPage() {
  const t = await getTranslations('findBooking');

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-950">
      <main className="mx-auto max-w-lg px-4 py-16 sm:px-6">
        <h1 className="text-title-sm font-semibold text-gray-900 dark:text-gray-100">
          {t('title')}
        </h1>
        <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">
          {t('intro')}
        </p>

        <Panel className="mt-5">
          {/* Navigates to /r/<reference>: the reference is the address. */}
          <form
            action="/r/redirect"
            method="get"
            className="flex flex-wrap items-end gap-3"
          >
            <label className="block flex-1">
              <span className="label-cap">{t('reference')}</span>
              <input
                type="text"
                name="reference"
                required
                autoCapitalize="characters"
                spellCheck={false}
                placeholder="WFGAQR"
                className="mt-1.5 w-full border border-gray-300 px-3 py-2 font-mono text-theme-sm uppercase tabular dark:border-gray-700 dark:bg-gray-900 dark:text-white"
              />
            </label>
            <button
              type="submit"
              className="label-cap-sm bg-brand-500 px-5 py-2.5 font-medium text-white hover:bg-brand-600"
            >
              {t('open')}
            </button>
          </form>
        </Panel>

        <p className="mt-4 text-theme-xs text-gray-500 dark:text-gray-400">
          {t('lost')}
        </p>
      </main>
    </div>
  );
}
