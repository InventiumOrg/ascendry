import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

import LandingRecord from '@/components/landing/LandingRecord';
import { homeForSession } from '@/server/session';

export const metadata: Metadata = {
  title: 'Ascendry — hand out a scooter, availability follows by itself',
  description:
    'Ascendry tracks where every machine is, what is free to rent and what it earned. Positions come from an append-only ledger, so every pin on the map leads back to the reading that put it there.',
};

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
 */
export default async function HomePage() {
  const home = await homeForSession();
  if (home !== '/sign-in') redirect(home);
  return <LandingRecord />;
}
