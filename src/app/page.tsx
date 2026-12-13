import { auth } from '@clerk/nextjs/server';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

import LandingRecord from '@/components/landing/LandingRecord';

export const metadata: Metadata = {
  title: 'Ascendry — hand out a scooter, availability follows by itself',
  description:
    'Ascendry tracks where every machine is, what is free to rent and what it earned. Positions come from an append-only ledger, so every pin on the map leads back to the reading that put it there.',
};

/**
 * The landing record is the only marketing surface of this app.
 *
 * An authenticated visitor never sees it: the session resolves on the server
 * and redirects to the dashboard before any HTML is sent, which also means an
 * anonymous visitor gets the record itself in the first response rather than a
 * spinner waiting for Clerk to load on the client.
 */
export default async function HomePage() {
  const { userId } = await auth();
  if (userId) redirect('/dashboard');
  return <LandingRecord />;
}
