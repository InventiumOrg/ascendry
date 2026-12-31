import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { redirect } from 'next/navigation';

import LocaleBoundary from '@/components/common/LocaleBoundary';
import LandingRecord from '@/components/landing/LandingRecord';
import { homeForSession } from '@/server/session';

/**
 * The title and description follow the reader's language too.
 *
 * `generateMetadata` replaces the static `metadata` export because a static one
 * cannot read the locale cookie. It costs this page nothing: the page below
 * already resolves the session, so it was never static to begin with.
 */
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('landing.meta');

  return {
    title: t('title'),
    description: t('description'),
  };
}

/**
 * The landing record is the only marketing surface of this app.
 *
 * An authenticated visitor never sees it: the session resolves on the server
 * and redirects to whichever home they have before any HTML is sent, which also
 * means an anonymous visitor gets the record itself in the first response
 * rather than a spinner waiting for Clerk to load on the client.
 *
 * Which home is `homeForSession`'s answer, not `/dashboard`. A renter sent to
 * the operator console is issue #2, and this page was one of the five places
 * that sent them there.
 *
 * `LocaleBoundary` is what makes the record readable in Vietnamese: it resolves
 * the locale cookie on the server and hands `next-intl` both the messages and a
 * `LocaleProvider`, the same shape `StorefrontChrome` uses. Reading a cookie
 * costs a page its static rendering — and this one had none to lose, because
 * `homeForSession()` above reads the session on every request.
 */
export default async function HomePage() {
  const home = await homeForSession();
  if (home !== '/sign-in') redirect(home);
  return (
    <LocaleBoundary>
      <LandingRecord />
    </LocaleBoundary>
  );
}
