import { getTranslations } from 'next-intl/server';
import Link from 'next/link';

import LanguageToggleButton from '@/components/common/LanguageToggleButton';

/**
 * The chrome both public surfaces share.
 *
 * The app's chrome arrives on a public page as white paper over the grey ground at
 * the top edge — same colour, same flatness, same mono label voice — so the
 * landing record and the rate schedule read as two sheets of one set rather
 * than two websites. The nav items differ per surface, which is why they are
 * passed in: each page lists its own sheets, then the sibling surface.
 *
 * The four words the chrome says itself — the two doors, the sibling link, and
 * "open the app" — live under `landing.chrome` and are read from there by both
 * surfaces. They are one set of words on one piece of furniture, so the rate
 * schedule reads them out of the landing namespace rather than keeping a second
 * copy that could drift.
 *
 * The language toggle sits here, next to the doors, for the same reason the
 * storefront puts it in its own header: it is the one control that changes
 * every other word on the page, so it belongs where a reader looks first.
 */

export type NavItem = [href: string, label: string];

export async function PublicHeader({
  nav,
  navLabel,
  authed = false,
}: {
  nav: NavItem[];
  navLabel: string;
  /** A signed-in visitor is offered the app, not a second account. */
  authed?: boolean;
}) {
  const t = await getTranslations('landing.chrome');

  return (
    <header className="sticky top-0 z-20 border-b border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-dark">
      <div className="mx-auto flex h-14 max-w-[1536px] items-center gap-4 px-4 sm:gap-8 sm:px-6">
        <Link
          href="/"
          className="flex items-center gap-2.5 text-[20px] leading-none font-bold tracking-tight text-gray-900 dark:text-gray-100"
        >
          <span className="flex h-7 w-7 items-center justify-center rounded-md bg-brand-500 text-white"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="7.5" stroke="currentColor" strokeWidth="1.8"/><circle cx="12" cy="12" r="1.9" fill="currentColor"/><path d="M12 4.5V7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/><path d="M18.5 15.5 16.2 14.2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/><path d="M5.5 15.5 7.8 14.2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg></span>
          Ascendry
        </Link>
        <nav aria-label={navLabel} className="hidden gap-6 lg:flex">
          {nav.map(([href, label]) => (
            <a
              key={href}
              href={href}
              className="text-theme-sm font-medium text-gray-600 transition-colors hover:text-brand-600 dark:text-gray-400 dark:hover:text-gray-100"
            >
              {label}
            </a>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2 sm:gap-3">
          <LanguageToggleButton />
          {authed ? (
            <Link
              href="/go"
              className="flex h-9 items-center rounded-sm bg-gray-50 px-3 text-[13px] font-semibold text-brand-900 transition-colors hover:bg-white sm:px-4"
            >
              {t('openApp')}
            </Link>
          ) : (
            <>
              <Link
                href="/sign-in"
                className="flex h-9 items-center rounded-sm border border-white/25 px-3 text-[13px] font-semibold text-white transition-colors hover:bg-white/10 sm:px-4"
              >
                {t('signIn')}
              </Link>
              <Link
                href="/sign-up"
                className="flex h-9 items-center rounded-sm bg-gray-50 px-3 text-[13px] font-semibold text-brand-900 transition-colors hover:bg-white sm:px-4"
              >
                {t('createAccount')}
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}

export async function PublicFooter({
  formIndex,
  note,
  authed = false,
}: {
  /** What the product is, in a few words. */
  formIndex: string;
  note: string;
  authed?: boolean;
}) {
  const t = await getTranslations('landing.chrome');

  return (
    <footer className="border-t border-gray-200 dark:border-gray-800">
      <div className="mx-auto flex max-w-[1536px] flex-wrap items-center gap-x-8 gap-y-2 px-4 py-5 sm:px-6">
        <span className="text-theme-sm font-semibold text-gray-900 dark:text-gray-100">
          Ascendry
        </span>
        <span className="text-theme-sm text-gray-500 dark:text-gray-400">{formIndex}</span>
        <span className="text-theme-sm text-gray-500 dark:text-gray-400">{note}</span>
        <span className="ml-auto flex gap-5">
          <Link
            href="/pricing"
            className="text-theme-sm font-medium text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-100"
          >
            {t('pricing')}
          </Link>
          {authed ? (
            <Link
              href="/go"
              className="text-theme-sm font-medium text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-100"
            >
              {t('openApp')}
            </Link>
          ) : (
            <>
              <Link
                href="/sign-in"
                className="text-theme-sm font-medium text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-100"
              >
                {t('signIn')}
              </Link>
              <Link
                href="/sign-up"
                className="text-theme-sm font-medium text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-100"
              >
                {t('createAccount')}
              </Link>
            </>
          )}
        </span>
      </div>
    </footer>
  );
}
