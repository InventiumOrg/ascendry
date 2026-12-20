'use server';

/**
 * Founding a rental business.
 *
 * Separate from signing up, which is the whole point of issue #2: an account is
 * an account, and a business is something a person deliberately creates. Until
 * this action runs, a signed-in user is a renter with no tenant, no role and no
 * console — which is what `plan-clerk-orgs.md:50` means by "renters hold
 * personal accounts".
 */

import { redirect } from 'next/navigation';

import { currentPrincipal } from '@/lib/data-server';
import { registerOperator } from '@/server/session';

export type RegisterResult = { ok: false; message: string };

/**
 * Create the caller's business and send them to its console.
 *
 * Returns only a failure: success redirects, so there is no success state for a
 * form to render. The name is required rather than defaulted — a defaulted
 * "My business" is exactly the row this fix exists to stop creating, and a
 * person who means to run a rental business can type its name.
 */
export async function createBusiness(form: FormData): Promise<RegisterResult> {
  // Already an operator. Not an error — a double submit, or a second tab — and
  // the console is where they were going anyway.
  const existing = await currentPrincipal();
  if (existing) redirect('/dashboard');

  const name = String(form.get('name') ?? '').trim();
  if (name.length < 2) {
    return { ok: false, message: 'Give the business a name — two characters or more' };
  }
  if (name.length > 80) {
    return { ok: false, message: 'That name is too long for a business name' };
  }

  await registerOperator(name);
  redirect('/dashboard');
}
