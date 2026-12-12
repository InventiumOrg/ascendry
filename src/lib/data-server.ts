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
import { currentPrincipal, currentUserId, ensurePrincipal } from '@/server/session';

/**
 * The principal for this screen.
 *
 * Signed out goes to sign-in. Signed in with no tenant *creates* one rather
 * than sending the operator to a setup step: registering is the moment a
 * business is created, and `(admin)/layout.tsx` has already done this before
 * any page under it renders. Pages call this so they are not relying on the
 * layout having run — a screen that assumed it would break the day somebody
 * renders one outside that layout.
 */
export async function requireScreenPrincipal(): Promise<Principal> {
  const existing = await currentPrincipal();
  if (existing) return existing;

  const userId = await currentUserId();
  if (!userId) redirect('/sign-in');

  return ensurePrincipal();
}

export { currentPrincipal, currentUserId };
