'use server';

/** A renter attaching a guest booking to the account they have just made. */

import { revalidatePath } from 'next/cache';

import { requireScreenPrincipal } from '@/lib/data-server';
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
 */
export async function claim(form: FormData): Promise<ClaimResult> {
  const principal = await requireScreenPrincipal();

  const reference = String(form.get('reference') ?? '')
    .replace(/[^A-Za-z0-9]/g, '')
    .toUpperCase();
  const phone = String(form.get('phone') ?? '').replace(/\s+/g, '');

  if (!reference || !phone) {
    return { ok: false, message: 'Both the reference and the phone number are needed' };
  }

  const rental = await rentalByReference(reference);

  // One answer for "no such booking", "wrong number" and "belongs to another
  // operator", so this cannot be used to find out which references exist.
  const wrong = {
    ok: false,
    message: 'That reference and phone number do not match a booking we can attach',
  };

  if (!rental) return wrong;
  if (rental.tenantId !== principal.tenantId) return wrong;
  if (rental.customerPhone.replace(/\s+/g, '') !== phone) return wrong;

  const attached = await claimCustomer(
    principal.tenantId,
    rental.customerId,
    principal.userId,
  );
  if (!attached) return wrong;

  revalidatePath('/account/rentals');
  return {
    ok: true,
    message: `Attached. Every booking under ${phone} is now on this account.`,
  };
}
