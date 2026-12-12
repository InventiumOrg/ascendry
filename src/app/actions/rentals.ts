'use server';

/**
 * What the counter does, as server actions.
 *
 * Each one resolves the principal, calls the single domain function that owns
 * the transaction, and revalidates. No business rule lives here: an action that
 * decided anything would be a second place the rule existed, and the API routes
 * calling the same functions would drift from it.
 *
 * Every action returns `{ ok }` with a message rather than throwing, because
 * these are posted from forms a person is standing in front of. "That machine
 * was promised to somebody else" has to reach the screen; an exception reaches
 * a log.
 */

import { revalidatePath } from 'next/cache';

import { requireScreenPrincipal } from '@/lib/data-server';
import {
  cancel,
  confirm,
  decline,
  extend,
  handOut,
  markNoShow,
  recordPayment,
  returnRental,
} from '@/server/rentals';

export type ActionResult = { ok: boolean; message: string };

/** Everything a rental shows up on. Cheaper than working out which. */
function refreshRentalSurfaces(rentalId?: number) {
  revalidatePath('/rentals');
  revalidatePath('/rentals/requests');
  revalidatePath('/rentals/out');
  revalidatePath('/rentals/overdue');
  revalidatePath('/dashboard');
  revalidatePath('/fleet');
  revalidatePath('/jobs');
  if (rentalId) revalidatePath(`/rentals/${rentalId}`);
}

function num(form: FormData, key: string): number | undefined {
  const raw = form.get(key);
  if (raw === null || String(raw).trim() === '') return undefined;
  const n = Number(raw);
  return Number.isFinite(n) ? n : undefined;
}

export async function confirmRental(form: FormData): Promise<ActionResult> {
  const p = await requireScreenPrincipal();
  const id = num(form, 'rentalId');
  if (!id) return { ok: false, message: 'No rental named' };

  const result = await confirm(p, id, {
    vehicleId: num(form, 'vehicleId'),
    note: String(form.get('note') ?? ''),
  });

  refreshRentalSurfaces(id);
  return result.ok
    ? { ok: true, message: `Confirmed, vehicle ${result.vehicleId} assigned` }
    : { ok: false, message: readable(result.reason) };
}

export async function declineRental(form: FormData): Promise<ActionResult> {
  const p = await requireScreenPrincipal();
  const id = num(form, 'rentalId');
  const reason = String(form.get('reason') ?? '').trim();
  if (!id) return { ok: false, message: 'No rental named' };
  if (!reason) return { ok: false, message: 'Say why, so the customer can be told' };

  const ok = await decline(p, id, reason);
  refreshRentalSurfaces(id);
  return ok
    ? { ok: true, message: 'Declined' }
    : { ok: false, message: 'Could not decline it — it may have moved on already' };
}

export async function handOutRental(form: FormData): Promise<ActionResult> {
  const p = await requireScreenPrincipal();
  const id = num(form, 'rentalId');
  if (!id) return { ok: false, message: 'No rental named' };

  const collateral = form
    .getAll('collateral')
    .map(String)
    .filter((kind): kind is 'national_id' | 'driver_licence' | 'passport' =>
      ['national_id', 'driver_licence', 'passport'].includes(kind),
    );

  const result = await handOut(p, id, {
    odometerKm: num(form, 'odometerKm'),
    fuelPct: num(form, 'fuelPct'),
    chargePct: num(form, 'chargePct'),
    collateral,
    note: String(form.get('note') ?? ''),
  });

  refreshRentalSurfaces(id);
  return result.ok
    ? {
        ok: true,
        message: collateral.length
          ? `Handed out, ${collateral.length} document${collateral.length === 1 ? '' : 's'} in the drawer`
          : 'Handed out',
      }
    : { ok: false, message: readable(result.reason) };
}

export async function returnRentalAction(form: FormData): Promise<ActionResult> {
  const p = await requireScreenPrincipal();
  const id = num(form, 'rentalId');
  if (!id) return { ok: false, message: 'No rental named' };

  const result = await returnRental(p, id, {
    odometerKm: num(form, 'odometerKm'),
    fuelPct: num(form, 'fuelPct'),
    chargePct: num(form, 'chargePct'),
    stationId: num(form, 'stationId'),
    damaged: form.get('damaged') === 'on',
    releaseCollateral: form.get('releaseCollateral') !== 'no',
    note: String(form.get('note') ?? ''),
  });

  refreshRentalSurfaces(id);
  if (!result.ok) return { ok: false, message: readable(result.reason) };

  const parts = ['Returned'];
  if (result.hoursLate > 0) {
    parts.push(
      `${result.hoursLate} h late, fee ${(result.lateFeeCents / 100).toFixed(2)} USD${
        result.capped ? ' (capped at the daily rate)' : ''
      }`,
    );
  }
  if (result.balanceCents > 0) {
    parts.push(`${(result.balanceCents / 100).toFixed(2)} USD still to collect`);
  }
  return { ok: true, message: parts.join(' · ') };
}

export async function extendRental(form: FormData): Promise<ActionResult> {
  const p = await requireScreenPrincipal();
  const id = num(form, 'rentalId');
  const dueAtRaw = String(form.get('dueAt') ?? '');
  if (!id) return { ok: false, message: 'No rental named' };

  const dueAt = new Date(dueAtRaw);
  if (Number.isNaN(dueAt.getTime())) {
    return { ok: false, message: 'Choose when it is now due back' };
  }

  const result = await extend(p, id, dueAt);
  refreshRentalSurfaces(id);
  return result.ok
    ? {
        ok: true,
        message: `Extended, repriced as one rental at ${(result.priceCents / 100).toFixed(2)} USD`,
      }
    : { ok: false, message: readable(result.reason) };
}

export async function cancelRental(form: FormData): Promise<ActionResult> {
  const p = await requireScreenPrincipal();
  const id = num(form, 'rentalId');
  if (!id) return { ok: false, message: 'No rental named' };

  const noShow = form.get('noShow') === 'on';
  const reason = String(form.get('reason') ?? '').trim();
  const ok = noShow
    ? await markNoShow(p, id, reason || undefined)
    : await cancel(p, id, reason || 'Cancelled at the counter');

  refreshRentalSurfaces(id);
  return ok
    ? { ok: true, message: noShow ? 'Recorded as a no-show' : 'Cancelled' }
    : {
        ok: false,
        message: 'Could not — a rental already out has to be returned, not cancelled',
      };
}

export async function takePayment(form: FormData): Promise<ActionResult> {
  const p = await requireScreenPrincipal();
  const id = num(form, 'rentalId');
  const amount = num(form, 'amountUsd');
  const kind = String(form.get('kind') ?? 'balance');
  if (!id) return { ok: false, message: 'No rental named' };
  if (amount === undefined) return { ok: false, message: 'How much?' };
  if (!['deposit', 'balance', 'refund', 'late_fee'].includes(kind)) {
    return { ok: false, message: 'Not a kind of payment this records' };
  }

  // Entry is in dollars because storage is in cents: the form is the one place
  // the two meet, and rounding here beats banking a float.
  const paymentId = await recordPayment(p, id, {
    kind: kind as 'deposit' | 'balance' | 'refund' | 'late_fee',
    amountCents: Math.round(amount * 100),
    method: (String(form.get('method') ?? 'cash') || 'cash') as
      | 'cash'
      | 'card'
      | 'transfer'
      | 'online',
    reference: String(form.get('reference') ?? ''),
  });

  refreshRentalSurfaces(id);
  return paymentId
    ? { ok: true, message: 'Recorded' }
    : { ok: false, message: 'Not allowed, or no such rental' };
}

/** Domain reasons are terse by design; the counter needs a sentence. */
function readable(reason: string): string {
  const map: Record<string, string> = {
    'not-allowed': 'Your role cannot do that',
    'not-found': 'No such rental',
    'none-available': 'Nothing of that type is free for those dates',
    'vehicle-not-free': 'That machine is promised to somebody else',
    'vehicle-promised-to-someone-else':
      'It is booked by somebody else for part of the new period',
    'already-moved': 'Somebody else moved this rental a moment ago — reload and look again',
    'no-vehicle-assigned': 'Confirm it first, so a machine is assigned',
    'no-plan': 'Nothing has priced this type yet — set a rate first',
    'no-rate-for-duration': 'The rate card has no price for a rental that long',
    'not-later': 'The new date has to be after the current one',
  };
  return map[reason] ?? reason;
}
