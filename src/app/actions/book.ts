'use server';

/**
 * Taking a booking from the public, or from a partner on a guest's behalf.
 *
 * One action for both, because they are the same transaction with a different
 * referrer attached. Splitting them would mean two places the licence check,
 * the zone lookup and the availability check had to agree.
 *
 * Every sentence this file returns is read by the guest who just pressed the
 * button, so they come from the catalogue rather than from here. `BookingForm`
 * calls this action directly — not the API routes — so the error codes those
 * routes now answer with never reached a renter; these strings are what a
 * failed booking actually says, which is why they are translated at the point
 * they are built.
 */

import { getTranslations } from 'next-intl/server';
import { revalidatePath } from 'next/cache';

import { upsertByPhone } from '@/server/customers';
import { tenantBySlug } from '@/server/principal';
import { request, type RequestResult } from '@/server/rentals';
import { currentUserId } from '@/server/session';

export type BookResult =
  | { ok: true; reference: string; priceCents: number; deliveryFeeCents: number; depositCents: number }
  | { ok: false; message: string };

function text(form: FormData, key: string): string {
  return String(form.get(key) ?? '').trim();
}

/** A coordinate the browser supplied, or null. Never a zero: zero is a place. */
function coord(form: FormData, key: string): number | null {
  const raw = text(form, key);
  if (!raw) return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}

/** The public booking form. The tenant comes from the storefront slug. */
export async function book(form: FormData): Promise<BookResult> {
  const t = await getTranslations('bookErrors');

  const slug = text(form, 'slug');
  const tenant = await tenantBySlug(slug);
  if (!tenant) return { ok: false, message: t('noStorefront') };

  const name = text(form, 'name');
  const phone = text(form, 'phone');
  if (!name) return { ok: false, message: t('noName') };
  if (!phone) return { ok: false, message: t('noPhone') };

  const stationId = Number(form.get('stationId'));
  const vehicleTypeId = Number(form.get('vehicleTypeId'));
  if (!Number.isFinite(stationId) || !Number.isFinite(vehicleTypeId)) {
    return { ok: false, message: t('noStationOrMachine') };
  }

  const startAt = new Date(text(form, 'startAt'));
  const dueAt = new Date(text(form, 'dueAt'));
  if (Number.isNaN(startAt.getTime()) || Number.isNaN(dueAt.getTime())) {
    return { ok: false, message: t('noDates') };
  }

  const pickup = text(form, 'pickup') === 'delivery' ? 'delivery' : 'station';
  const dropoff = text(form, 'dropoff') === 'collection' ? 'collection' : 'station';
  const flow = text(form, 'flow') === 'online' ? 'online' : 'traditional';

  const address = text(form, 'address');
  if ((pickup === 'delivery' || dropoff === 'collection') && !address) {
    return { ok: false, message: t('noAddress') };
  }

  // The customer record is created or matched before the rental, because the
  // rental cannot exist without one and a phone number is the only identity a
  // guest booking has.
  //
  // If the person booking happens to be signed in, the record is attached to
  // their account here. It is the cheapest moment to do it — the session is
  // right there — and skipping it was half of issue #2: a renter could book
  // while signed in and still find nothing on their rentals page, because
  // nothing had ever written `clerk_user_id`. They then had to "claim" a
  // booking they had just made themselves.
  //
  // Still optional, and the storefront stays public: most renters are tourists
  // renting once, and an account in front of a booking loses the booking.
  const clerkUserId = await currentUserId();

  const customerId = await upsertByPhone(tenant.id, {
    name,
    phone,
    email: text(form, 'email'),
    clerkUserId,
  });
  if (!customerId) return { ok: false, message: t('noCustomer') };

  const result = await request({
    tenantId: tenant.id,
    customerId,
    stationId,
    vehicleTypeId,
    flow,
    pickup,
    dropoff,
    startAt,
    dueAt,
    address: address
      ? {
          address,
          ward: text(form, 'ward'),
          district: text(form, 'district'),
          city: text(form, 'city'),
          // A delivery zone is usually a radius, and a radius cannot be tested
          // against a street name. The form offers to read the browser's
          // location for exactly this; without it only a ward-list zone can
          // match and a delivery next door reads as out of range.
          latitude: coord(form, 'latitude'),
          longitude: coord(form, 'longitude'),
        }
      : undefined,
    note: text(form, 'note'),
  });

  return finish(result, `/s/${slug}`);
}

/** A partner booking for their guest. Same door, with the referrer attached. */
export async function bookForGuest(form: FormData): Promise<BookResult> {
  const { requireScreenPrincipal } = await import('@/lib/data-server');
  const { partnerScope } = await import('@/lib/roles');

  const t = await getTranslations('bookErrors');
  const principal = await requireScreenPrincipal();
  const scope = partnerScope(principal);

  // A partner may only book under a partner they actually speak for. Reading
  // the id from the form and trusting it would let one hotel book commission
  // onto another's account.
  const partnerId = Number(form.get('partnerId'));
  if (scope !== null && !scope.includes(partnerId)) {
    return { ok: false, message: t('notYourPartner') };
  }

  const name = String(form.get('name') ?? '').trim();
  const phone = String(form.get('phone') ?? '').trim();
  if (!name || !phone) {
    return { ok: false, message: t('guestNameAndPhone') };
  }

  const customerId = await upsertByPhone(principal.tenantId, {
    name,
    phone,
    email: String(form.get('email') ?? '').trim(),
  });
  if (!customerId) return { ok: false, message: t('noGuest') };

  const startAt = new Date(String(form.get('startAt') ?? ''));
  const dueAt = new Date(String(form.get('dueAt') ?? ''));
  if (Number.isNaN(startAt.getTime()) || Number.isNaN(dueAt.getTime())) {
    return { ok: false, message: t('chooseTheDates') };
  }

  const address = String(form.get('address') ?? '').trim();
  const pickup = String(form.get('pickup') ?? '') === 'delivery' ? 'delivery' : 'station';

  const result = await request({
    tenantId: principal.tenantId,
    customerId,
    stationId: Number(form.get('stationId')),
    vehicleTypeId: Number(form.get('vehicleTypeId')),
    // A partner's guest pays at the counter: a hotel desk is not a card
    // terminal, and the traditional flow is what the station is set up for.
    flow: 'traditional',
    pickup,
    dropoff: 'station',
    startAt,
    dueAt,
    address: address ? { address } : undefined,
    partnerId,
    createdByUserId: principal.userId,
    note: String(form.get('note') ?? '').trim(),
  });

  return finish(result, '/partner');
}

/**
 * Domain reasons are terse; a person filling in a form needs a sentence.
 *
 * The reason is a stable code, so the catalogue holds one key per code and the
 * sentence is chosen in the reader's language. A code with no key left — one
 * from a path this action does not reach — falls through as itself rather than
 * as nothing, which is still the least bad answer for an unexpected refusal.
 */
async function finish(result: RequestResult, path: string): Promise<BookResult> {
  if (result.ok) {
    revalidatePath(path);
    revalidatePath('/rentals/requests');
    return {
      ok: true,
      reference: result.reference,
      priceCents: result.quote.ok ? result.quote.priceCents : 0,
      deliveryFeeCents: result.deliveryFeeCents,
      depositCents: result.quote.ok ? result.quote.depositCents : 0,
    };
  }

  const t = await getTranslations('bookErrors');
  return {
    ok: false,
    message: t.has(result.reason) ? t(result.reason) : result.reason,
  };
}
