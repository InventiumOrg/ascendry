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
 * Register the signed-in user as an operator, creating their business.
 *
 * This replaces `ensurePrincipal`, which created a tenant for *anybody* who
 * reached a signed-in screen. That made a renter — a tourist who booked a
 * scooter and then made an account — the owner-admin of a business called "My
 * business", which is the defect issue #2 reports. `plan.md:45` records that a
 * renter may hold an account, and `plan-clerk-orgs.md:50` records that renters
 * hold personal accounts with no organization; neither is true if signing in is
 * the same act as founding a company.
 *
 * So registration is now explicit and has a name attached: it runs from the
 * create-your-business form at `/start` and nowhere else. The cost is that an
 * operator has one extra screen to pass; the benefit is that "has a membership"
 * means somebody said they run a rental business.
 *
 * Idempotent: a user who already has a membership gets it back untouched, so a
 * double submit cannot make a second business.
 */
export async function registerOperator(businessName?: string): Promise<Principal> {
  const { userId } = await auth();
  if (!userId) throw new NotAuthorizedError('Not signed in');

  const existing = await principalFor(userId);
  if (existing) return existing;

  return createTenantForOwner(userId, businessName ?? 'My rental business');
}

/**
 * Which home this session has: operator console, renter page, or sign-in.
 *
 * One answer in one place, because every post-authentication redirect used to
 * name `/dashboard` literally — the sign-in form, the sign-up form, the SSO
 * callback, the landing page and the public header all did — and a renter sent
 * to `/dashboard` is the whole bug. The resolver at `/go` is the only thing
 * that should hard-code a destination.
 */
export async function homeForSession(): Promise<
  '/sign-in' | '/dashboard' | '/account/rentals'
> {
  const { userId, orgId } = await auth();
  if (!userId) return '/sign-in';
  const principal = await principalFor(userId, orgId);
  return principal ? '/dashboard' : '/account/rentals';
}
