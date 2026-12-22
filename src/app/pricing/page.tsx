import { auth } from '@clerk/nextjs/server';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import LocaleBoundary from '@/components/common/LocaleBoundary';
import PricingSchedule from '@/components/landing/PricingSchedule';

/**
 * The title and description follow the reader's language too, for the reason
 * `src/app/page.tsx` gives: a static `metadata` export cannot read the locale
 * cookie, and this page resolves the session anyway.
 */
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('pricing.meta');

  return {
    title: t('title'),
    description: t('description'),
  };
}

/**
 * The rate schedule stays visible to a signed-in owner.
 *
 * Unlike the landing record, which redirects an authenticated visitor to the
 * dashboard, someone already using the app is exactly who reads a pricing
 * page next — so the session is resolved only to swap the chrome's two doors
 * for one into the app.
 *
 * `LocaleBoundary` resolves the language the same way `StorefrontChrome` does.
 * It reads a cookie, which opts a page out of static rendering — this one was
 * already out, because `auth()` below reads the request on every visit.
 */
export default async function PricingPage() {
  const { userId } = await auth();
  return (
    <LocaleBoundary>
      <PricingSchedule authed={Boolean(userId)} />
    </LocaleBoundary>
  );
}
