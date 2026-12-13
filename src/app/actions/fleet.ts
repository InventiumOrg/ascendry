'use server';

/** Stations, zones, machines, rates, maintenance, people and partners. */

import { revalidatePath } from 'next/cache';

import { requireScreenPrincipal } from '@/lib/data-server';
import { createPartner, setPartnerStations, updatePartner } from '@/server/partners';
import {
  removeMember,
  setMemberPartners,
  setMemberRole,
  setMemberStations,
} from '@/server/principal';
import {
  inviteToTenant,
  revokeInvitation,
  syncMembersFromClerk,
} from '@/server/organizations';
import { createRatePlan } from '@/server/pricing';
import { assign, advance } from '@/server/jobs';
import { reject as rejectDocument, verify as verifyDocument } from '@/server/documents';
import { createStation, createZone, deleteZone, updateStation } from '@/server/stations';
import {
  closeMaintenance,
  createVehicle,
  createVehicleType,
  openMaintenance,
  retireVehicle,
  updateVehicle,
} from '@/server/vehicles';
import { isRole } from '@/lib/roles';

export type ActionResult = { ok: boolean; message: string };

function num(form: FormData, key: string): number | undefined {
  const raw = form.get(key);
  if (raw === null || String(raw).trim() === '') return undefined;
  const n = Number(raw);
  return Number.isFinite(n) ? n : undefined;
}

function text(form: FormData, key: string): string {
  return String(form.get(key) ?? '').trim();
}

/** Dollars in, cents stored. The form is the one place the two units meet. */
function cents(form: FormData, key: string): number | undefined {
  const dollars = num(form, key);
  return dollars === undefined ? undefined : Math.round(dollars * 100);
}

/* -------------------------------- stations -------------------------------- */

export async function saveStation(form: FormData): Promise<ActionResult> {
  const p = await requireScreenPrincipal();
  const id = num(form, 'stationId');
  const name = text(form, 'name');
  if (!name) return { ok: false, message: 'A station needs a name' };

  const input = {
    name,
    address: text(form, 'address'),
    ward: text(form, 'ward'),
    district: text(form, 'district'),
    city: text(form, 'city'),
    country: text(form, 'country') || 'Vietnam',
    latitude: num(form, 'latitude') ?? null,
    longitude: num(form, 'longitude') ?? null,
    capacity: num(form, 'capacity') ?? 0,
    opensAt: text(form, 'opensAt') || '07:00',
    closesAt: text(form, 'closesAt') || '19:00',
    phone: text(form, 'phone'),
  };

  const ok = id ? await updateStation(p, id, input) : (await createStation(p, input)) !== null;
  revalidatePath('/stations');
  if (id) revalidatePath(`/stations/${id}`);
  revalidatePath('/fleet/map');

  return ok
    ? { ok: true, message: id ? 'Saved' : `${name} added` }
    : { ok: false, message: 'Your role cannot change stations' };
}

export async function addZone(form: FormData): Promise<ActionResult> {
  const p = await requireScreenPrincipal();
  const stationId = num(form, 'stationId');
  const name = text(form, 'name');
  if (!stationId || !name) return { ok: false, message: 'A zone needs a station and a name' };

  const radiusKm = num(form, 'radiusKm');
  const wards = text(form, 'wards')
    .split(',')
    .map((w) => w.trim())
    .filter(Boolean);

  if (radiusKm === undefined && wards.length === 0) {
    return { ok: false, message: 'Give a radius, or name the wards it covers' };
  }

  const id = await createZone(p, {
    stationId,
    name,
    radiusM: radiusKm === undefined ? null : Math.round(radiusKm * 1000),
    wards,
    // A zone fee of nothing is what "free if it is close" means.
    feeCents: cents(form, 'feeUsd') ?? 0,
  });

  revalidatePath(`/stations/${stationId}`);
  return id
    ? { ok: true, message: `${name} added` }
    : { ok: false, message: 'Not allowed, or no such station' };
}

export async function removeZone(form: FormData): Promise<ActionResult> {
  const p = await requireScreenPrincipal();
  const id = num(form, 'zoneId');
  const stationId = num(form, 'stationId');
  if (!id) return { ok: false, message: 'No zone named' };

  const ok = await deleteZone(p, id);
  if (stationId) revalidatePath(`/stations/${stationId}`);
  return ok ? { ok: true, message: 'Zone removed' } : { ok: false, message: 'Not allowed' };
}

/* -------------------------------- vehicles -------------------------------- */

export async function saveVehicle(form: FormData): Promise<ActionResult> {
  const p = await requireScreenPrincipal();
  const id = num(form, 'vehicleId');
  const typeId = num(form, 'typeId');
  const homeStationId = num(form, 'homeStationId');

  if (!id && (!typeId || !homeStationId)) {
    return { ok: false, message: 'A machine needs a type and a home station' };
  }

  // Kept apart from the two required ids: on an edit both are optional
  // ("leave it where it is"), on a create neither is.
  const input = {
    plate: text(form, 'plate'),
    vin: text(form, 'vin'),
    odometerKm: num(form, 'odometerKm'),
    registrationExpiresAt: text(form, 'registrationExpiresAt') || null,
    insuranceExpiresAt: text(form, 'insuranceExpiresAt') || null,
    tagId: text(form, 'tagId') || null,
    note: text(form, 'note'),
  };

  const ok = id
    ? await updateVehicle(p, id, { ...input, typeId, homeStationId })
    : (await createVehicle(p, {
        ...input,
        // Guarded above: a create without both is refused before reaching here.
        typeId: typeId as number,
        homeStationId: homeStationId as number,
      })) !== null;

  revalidatePath('/fleet');
  revalidatePath('/fleet/map');
  if (id) revalidatePath(`/fleet/${id}`);

  return ok
    ? { ok: true, message: id ? 'Saved' : 'Machine added' }
    : { ok: false, message: 'Not allowed, or that station is not yours' };
}

export async function retire(form: FormData): Promise<ActionResult> {
  const p = await requireScreenPrincipal();
  const id = num(form, 'vehicleId');
  if (!id) return { ok: false, message: 'No machine named' };

  const ok = await retireVehicle(p, id);
  revalidatePath('/fleet');
  return ok
    ? { ok: true, message: 'Retired. Its history stays.' }
    : {
        ok: false,
        message: 'Not allowed, or it is out with a customer — deal with the rental first',
      };
}

export async function saveVehicleType(form: FormData): Promise<ActionResult> {
  const p = await requireScreenPrincipal();
  const name = text(form, 'name');
  const klass = text(form, 'class');
  const power = text(form, 'power');
  if (!name || !klass || !power) {
    return { ok: false, message: 'A type needs a name, a class and a power source' };
  }

  const id = await createVehicleType(p, {
    name,
    class: klass,
    power,
    licenceRequired: form.get('licenceRequired') === 'on',
    licenceClass: text(form, 'licenceClass'),
    engineCc: num(form, 'engineCc') ?? null,
    depositCents: cents(form, 'depositUsd') ?? 0,
    helmetCount: num(form, 'helmetCount') ?? 1,
    minChargePct: num(form, 'minChargePct'),
  });

  revalidatePath('/fleet/types');
  return id
    ? { ok: true, message: `${name} added` }
    : { ok: false, message: 'Your role cannot add types' };
}

/* --------------------------------- rates ---------------------------------- */

export async function saveRatePlan(form: FormData): Promise<ActionResult> {
  const p = await requireScreenPrincipal();
  const vehicleTypeId = num(form, 'vehicleTypeId');
  if (!vehicleTypeId) return { ok: false, message: 'Which type is this for?' };

  // A rate of nothing means "not offered", not free. Said on the form too.
  const id = await createRatePlan(p, {
    vehicleTypeId,
    stationId: num(form, 'stationId') ?? null,
    hourlyCents: cents(form, 'hourlyUsd') ?? 0,
    dailyCents: cents(form, 'dailyUsd') ?? 0,
    weeklyCents: cents(form, 'weeklyUsd') ?? 0,
    lateFeeCentsPerHour: cents(form, 'lateFeeUsd') ?? 0,
  });

  revalidatePath('/rates');
  return id
    ? {
        ok: true,
        message: 'Rate added. Rentals already quoted keep the price they were given.',
      }
    : { ok: false, message: 'Your role cannot set rates' };
}

/* ------------------------------- maintenance ------------------------------ */

export async function openJob(form: FormData): Promise<ActionResult> {
  const p = await requireScreenPrincipal();
  const vehicleId = num(form, 'vehicleId');
  if (!vehicleId) return { ok: false, message: 'No machine named' };

  const dueAtRaw = text(form, 'dueAt');
  const id = await openMaintenance(p, {
    vehicleId,
    kind: text(form, 'kind') || 'service',
    reason: text(form, 'reason'),
    dueAt: dueAtRaw ? new Date(dueAtRaw) : null,
    dueOdometerKm: num(form, 'dueOdometerKm') ?? null,
    startNow: form.get('startNow') === 'on',
  });

  revalidatePath('/fleet/maintenance');
  revalidatePath('/fleet');
  return id
    ? { ok: true, message: form.get('startNow') === 'on' ? 'Off the road' : 'Scheduled' }
    : {
        ok: false,
        message:
          'Not allowed, or the machine is promised to a customer — deal with the rental first',
      };
}

export async function closeJob(form: FormData): Promise<ActionResult> {
  const p = await requireScreenPrincipal();
  const id = num(form, 'jobId');
  if (!id) return { ok: false, message: 'No job named' };

  const ok = await closeMaintenance(p, id, {
    costCents: cents(form, 'costUsd'),
    note: text(form, 'note'),
  });

  revalidatePath('/fleet/maintenance');
  revalidatePath('/fleet');
  return ok
    ? { ok: true, message: 'Closed. Back on the road unless another job holds it.' }
    : { ok: false, message: 'Not allowed, or no such job' };
}

/* ------------------------------ delivery jobs ----------------------------- */

export async function assignJob(form: FormData): Promise<ActionResult> {
  const p = await requireScreenPrincipal();
  const jobId = num(form, 'jobId');
  const membershipId = num(form, 'membershipId');
  if (!jobId || !membershipId) return { ok: false, message: 'Which job, and to whom?' };

  const ok = await assign(p, jobId, membershipId);
  revalidatePath('/jobs');
  return ok ? { ok: true, message: 'Assigned' } : { ok: false, message: 'Not allowed' };
}

export async function advanceJob(form: FormData): Promise<ActionResult> {
  const p = await requireScreenPrincipal();
  const jobId = num(form, 'jobId');
  const status = text(form, 'status');
  if (!jobId || !['en_route', 'done', 'failed'].includes(status)) {
    return { ok: false, message: 'Which job, and to what?' };
  }

  const ok = await advance(p, jobId, status as 'en_route' | 'done' | 'failed', {
    note: text(form, 'note'),
    latitude: num(form, 'latitude') ?? null,
    longitude: num(form, 'longitude') ?? null,
  });

  revalidatePath('/jobs');
  revalidatePath('/fleet/map');
  return ok ? { ok: true, message: 'Updated' } : { ok: false, message: 'Not allowed' };
}

/* -------------------------------- documents ------------------------------- */

export async function decideDocument(form: FormData): Promise<ActionResult> {
  const p = await requireScreenPrincipal();
  const id = num(form, 'documentId');
  const rentalId = num(form, 'rentalId');
  if (!id) return { ok: false, message: 'No document named' };

  if (text(form, 'outcome') === 'rejected') {
    const reason = text(form, 'reason');
    if (!reason) return { ok: false, message: 'Say what was wrong with it' };
    const ok = await rejectDocument(p, id, reason);
    if (rentalId) revalidatePath(`/rentals/${rentalId}`);
    return ok
      ? { ok: true, message: 'Rejected. The image is deleted today.' }
      : { ok: false, message: 'Not allowed' };
  }

  const ok = await verifyDocument(p, id, {
    numberLast4: text(form, 'numberLast4'),
    licenceClass: text(form, 'licenceClass'),
    issuingCountry: text(form, 'issuingCountry'),
    expiresAt: text(form, 'expiresAt') || null,
  });

  if (rentalId) revalidatePath(`/rentals/${rentalId}`);
  return ok
    ? { ok: true, message: 'Verified. Only the last four digits are kept.' }
    : { ok: false, message: 'Not allowed' };
}

/* --------------------------------- partners ------------------------------- */

export async function savePartner(form: FormData): Promise<ActionResult> {
  const p = await requireScreenPrincipal();
  const id = num(form, 'partnerId');
  const name = text(form, 'name');
  if (!name) return { ok: false, message: 'A partner needs a name' };

  const commissionPct = num(form, 'commissionPct') ?? 0;
  const input = {
    name,
    kind: text(form, 'kind') || 'hotel',
    contactName: text(form, 'contactName'),
    phone: text(form, 'phone'),
    email: text(form, 'email'),
    address: text(form, 'address'),
    // Basis points, so 12.5% is 1250 and nothing is held as a float.
    commissionBps: Math.round(commissionPct * 100),
  };

  const stationIds = form.getAll('stationIds').map(Number).filter(Number.isFinite);

  let ok: boolean;
  if (id) {
    ok = await updatePartner(p, id, input);
    if (ok) await setPartnerStations(p, id, stationIds);
  } else {
    ok = (await createPartner(p, { ...input, stationIds })) !== null;
  }

  revalidatePath('/partners');
  return ok
    ? { ok: true, message: id ? 'Saved' : `${name} added` }
    : { ok: false, message: 'Your role cannot change partners' };
}

/* ---------------------------------- people -------------------------------- */

export async function saveMember(form: FormData): Promise<ActionResult> {
  const p = await requireScreenPrincipal();
  const membershipId = num(form, 'membershipId');
  const role = text(form, 'role');
  if (!membershipId) return { ok: false, message: 'Nobody named' };
  if (!isRole(role)) return { ok: false, message: `"${role}" is not a role` };

  const changed = await setMemberRole(p, membershipId, role);
  if (!changed) return { ok: false, message: 'Only an admin changes roles' };

  // Assignments are set after the role, because changing the role clears the
  // ones the new role cannot use.
  const stationIds = form.getAll('stationIds').map(Number).filter(Number.isFinite);
  const partnerIds = form.getAll('partnerIds').map(Number).filter(Number.isFinite);
  if (stationIds.length > 0) await setMemberStations(p, membershipId, stationIds);
  if (partnerIds.length > 0) await setMemberPartners(p, membershipId, partnerIds);

  revalidatePath('/people');
  return { ok: true, message: 'Saved' };
}

/**
 * Invite somebody to work here.
 *
 * The screen's missing half. Until now a membership row could only come from
 * `db:seed` or the first-sign-in bootstrap, which meant a real operator had no
 * way to bring in a single counter clerk. Clerk owns the token, the email, the
 * expiry and the accept flow; this adds the role the person is being invited
 * *as*, pinned to the invitation so it survives until they click the link.
 */
export async function invitePerson(form: FormData): Promise<ActionResult> {
  const p = await requireScreenPrincipal();
  const emailAddress = text(form, 'email');
  const role = text(form, 'role');
  const displayName = text(form, 'displayName');

  if (!emailAddress) return { ok: false, message: 'An email address is needed to send it to' };
  if (!isRole(role)) return { ok: false, message: `"${role}" is not a role` };

  try {
    const invitation = await inviteToTenant(p, { emailAddress, role, displayName });
    revalidatePath('/people');
    return { ok: true, message: `Invitation sent to ${invitation.emailAddress}` };
  } catch (error) {
    // Clerk's refusals are the useful half of this message — a seat limit, an
    // address already invited, an address already a member — so they are shown
    // rather than flattened into "something went wrong".
    return { ok: false, message: error instanceof Error ? error.message : 'Could not invite' };
  }
}

/** Withdraw an invitation nobody has accepted yet. */
export async function withdrawInvitation(form: FormData): Promise<ActionResult> {
  const p = await requireScreenPrincipal();
  const invitationId = text(form, 'invitationId');
  if (!invitationId) return { ok: false, message: 'No invitation named' };

  try {
    await revokeInvitation(p, invitationId);
    revalidatePath('/people');
    return { ok: true, message: 'Invitation withdrawn' };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Could not withdraw' };
  }
}

/**
 * Re-read the roster from Clerk and make this tenant match.
 *
 * Here because webhook delivery is not a guarantee, and a missed
 * `organizationMembership.created` is a real employee who cannot start their
 * shift. An admin who can see the problem can fix it from the same screen
 * rather than waiting for somebody to replay an event.
 */
export async function syncPeople(): Promise<ActionResult> {
  const p = await requireScreenPrincipal();

  try {
    const report = await syncMembersFromClerk(p);
    revalidatePath('/people');
    if (report.skipped) {
      return { ok: true, message: 'This business has no Clerk organization to compare against' };
    }
    if (report.added === 0 && report.updated === 0 && report.removed === 0) {
      return { ok: true, message: 'Already in step with Clerk' };
    }
    return {
      ok: true,
      message: `${report.added} added, ${report.updated} relinked, ${report.removed} removed`,
    };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Could not sync' };
  }
}

export async function dropMember(form: FormData): Promise<ActionResult> {
  const p = await requireScreenPrincipal();
  const membershipId = num(form, 'membershipId');
  if (!membershipId) return { ok: false, message: 'Nobody named' };

  const ok = await removeMember(p, membershipId);
  revalidatePath('/people');
  return ok
    ? { ok: true, message: 'Removed' }
    : {
        ok: false,
        message: 'Not allowed — and the owner cannot be removed from their own business',
      };
}
