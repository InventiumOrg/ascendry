import { redirect } from 'next/navigation';

import { homeForSession } from '@/server/session';

/**
 * Where a signed-in person goes.
 *
 * One place, because there are now two possible homes and every caller used to
 * name `/dashboard` literally — the sign-in form, the sign-up form, the SSO
 * callback, the landing page and the public header all did. A renter sent to
 * `/dashboard` was the visible half of issue #2, so the destination is resolved
 * from the session instead of being written into five components.
 *
 * It renders nothing: `homeForSession` reads the membership on the server and
 * redirects before any HTML is sent.
 */
export const dynamic = 'force-dynamic';

export default async function GoPage() {
  redirect(await homeForSession());
}
