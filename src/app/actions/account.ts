'use server';

/** A renter attaching a guest booking to the account they have just made. */

import { revalidatePath } from 'next/cache';

import { currentUserId } from '@/lib/data-server';
import { claimCustomer } from '@/server/customers';
import { rentalByReference } from '@/server/rentals';

export type ClaimResult = { ok: boolean; message: string };

/**
 * Claim a guest booking with its reference **and** the phone number used.
 *
 * Both, deliberately. The reference alone is enough to *read* a booking — it is
 * printed on a receipt and read down a phone — but attaching it to an account
 * takes over the customer record, and with it every other booking that record
 * holds. Requiring the phone number means overhearing a reference is not enough
 * to inherit somebody's history.
 *
 * ## Which tenant the record is written in
 *
 * The **rental's**, not the claimer's. This used to compare
 * `rental.tenantId !== principal.tenantId` and refuse on any mismatch, which
 * refused every genuine claim: a renter's principal named a tenant created for
 * them, never the shop they rented from, so the two could not match unless the
 * claimer happened to be staff at that very business (issue #2).
 *
 * Nothing is lost by dropping that check. The guard that matters is the pair of
 * credentials — a reference *and* the phone number on that record — and
 * `claimCustomer` writes only where `clerk_user_id` is still null, so a record
 * already attached to someone cannot be taken from them.
 */
export async function claim(form: FormData): Promise<ClaimResult> {
  const userId = await currentUserId();
  if (!userId) return { ok: false, message: 'Sign in first, then claim the booking' };

  const reference = String(form.get('reference') ?? '')
    .replace(/[^A-Za-z0-9]/g, '')
    .toUpperCase();
  const phone = String(form.get('phone') ?? '').replace(/\s+/g, '');

  if (!reference || !phone) {
    return { ok: false, message: 'Both the reference and the phone number are needed' };
  }

  const rental = await rentalByReference(reference);

  // One answer for "no such booking", "wrong number" and "already on somebody
  // else's account", so this cannot be used to find out which references exist.
  const wrong = {
    ok: false,
    message: 'That reference and phone number do not match a booking we can attach',
  };

  if (!rental) return wrong;
  if (rental.customerPhone.replace(/\s+/g, '') !== phone) return wrong;

  const attached = await claimCustomer(rental.tenantId, rental.customerId, userId);
  if (!attached) return wrong;

  revalidatePath('/account/rentals');
  return {
    ok: true,
    message: `Attached. Every booking under ${phone} is now on this account.`,
  };
}
