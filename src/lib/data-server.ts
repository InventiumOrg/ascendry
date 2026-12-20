/**
 * The screens' data layer.
 *
 * This is the only place a surface reaches for data. Today each function
 * resolves the principal and calls `src/server` in the same process; when a
 * domain is split back out into its own service, only these bodies change and
 * the screens do not.
 *
 * Every function here is server-only. The `'server-only'` import makes that a
 * build error rather than a runtime surprise: a Client Component that imported
 * it would otherwise ship the database driver to the browser.
 */

import 'server-only';

import { redirect } from 'next/navigation';

import type { Principal } from '@/lib/roles';
import { currentPrincipal, currentUserId } from '@/server/session';

/**
 * The principal for an operator screen.
 *
 * Three states, three answers. Signed out goes to sign-in. Signed in **with** a
 * membership gets the principal. Signed in **without** one is a renter, and a
 * renter goes to their own rentals — not into an operator console, and above
 * all not into a business invented for them on the way in, which is what this
 * function used to do (issue #2).
 *
 * Pages call this as well as the layout, so a screen is not relying on the
 * layout having run: one rendered outside `(admin)` would otherwise read rows
 * for a principal nobody resolved.
 */
export async function requireScreenPrincipal(): Promise<Principal> {
  const existing = await currentPrincipal();
  if (existing) return existing;

  const userId = await currentUserId();
  if (!userId) redirect('/sign-in');

  // A signed-in non-member. Not an error and not an operator: a renter.
  redirect('/account/rentals');
}

/**
 * The user id for a renter screen.
 *
 * A renter has no principal — no tenant, no role, no membership — so a screen
 * that belongs to them cannot ask for one. Their own Clerk id *is* the scope,
 * and every read a renter surface makes is keyed on it.
 */
export async function requireRenterUserId(): Promise<string> {
  const userId = await currentUserId();
  if (!userId) redirect('/sign-in');
  return userId;
}

export { currentPrincipal, currentUserId };
