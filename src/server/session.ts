/**
 * The bridge from a Clerk session to a `Principal`.
 *
 * Kept apart from `principal.ts` so that file stays testable without a request:
 * it takes a user id and talks to the database, while this one reads
 * `next/headers` through Clerk and is therefore request-only.
 */

import { auth } from '@clerk/nextjs/server';
import { cache } from 'react';

import { createTenantForOwner, principalFor } from './principal';
import type { Principal } from '@/lib/roles';

/** Thrown when a route needs a principal and the caller has none. */
export class NotAuthorizedError extends Error {
  constructor(message = 'Not authorized') {
    super(message);
    this.name = 'NotAuthorizedError';
  }
}

/**
 * The principal for this request, or `null`.
 *
 * `null` covers both "not signed in" and "signed in but in no tenant". The two
 * are different to a screen — one redirects to sign-in, the other to a
 * create-your-business step — so `currentUserId` is exported alongside for a
 * caller that has to tell them apart.
 *
 * Memoised per request with `cache`. Every screen asks for the principal from
 * several places — the shell, the header, the page — and each one used to be its
 * own round trip to `memberships`. On a signed-in dashboard that was the query
 * that exhausted the connection pool, and on a brand-new account it was four
 * concurrent attempts to create the same tenant. One request now asks once.
 *
 * `orgId` is the active Clerk organization, passed through so a person who
 * belongs to two tenants is read as the one their session says they are in.
 */
export const currentPrincipal = cache(async (): Promise<Principal | null> => {
  const { userId, orgId } = await auth();
  if (!userId) return null;
  return principalFor(userId, orgId);
});

export async function currentUserId(): Promise<string | null> {
  const { userId } = await auth();
  return userId ?? null;
}

/**
 * The principal, or throw.
 *
 * For API routes and server functions where carrying on without one would mean
 * reading rows nobody proved they own. Throwing rather than returning null
 * means a caller cannot ignore it by accident.
 */
export async function requirePrincipal(): Promise<Principal> {
  const p = await currentPrincipal();
  if (!p) throw new NotAuthorizedError('No tenant membership for this session');
  return p;
}

/**
 * The principal for a signed-in user, creating their tenant on first arrival.
 *
 * This is the registration step from IM-44, and it runs on first *use* rather
 * than inside the sign-up form. A webhook or a form handler can be missed —
 * the browser closes, the request fails — and a user with no tenant is a user
 * who cannot see anything and cannot fix it themselves. Doing it here means the
 * tenant exists by the time the first screen renders, whatever route they
 * arrived by.
 */
export async function ensurePrincipal(businessName?: string): Promise<Principal> {
  const { userId } = await auth();
  if (!userId) throw new NotAuthorizedError('Not signed in');

  const existing = await principalFor(userId);
  if (existing) return existing;

  return createTenantForOwner(userId, businessName ?? 'My business');
}
