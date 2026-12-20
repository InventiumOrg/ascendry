/**
 * Rentals — the hinge of this product.
 *
 * A rental's status is the fold of `rental_events`, and the denormalised
 * `rentals.status` column is written in the same transaction as the event that
 * moved it. Nothing here updates a status without appending the row that
 * explains it; that is the whole discipline, and it is why "who handed this out
 * with a quarter tank" has an answer.
 *
 * The transactional invariants, each in exactly one place:
 *
 * - **Confirming** assigns a vehicle, writes the event, reserves the machine and
 *   banks the quoted price — one transaction. A confirmation that priced but did
 *   not reserve would promise the same scooter twice.
 * - **Handing out** writes the event with the condition readings, takes the
 *   collateral in the traditional flow, records where the machine is, and marks
 *   it rented.
 * - **Returning** writes the return, the closing position, the late fee the
 *   clock earned, the collateral release and the machine's new status.
 *
 * Money is whole US cents throughout.
 */

import { and, asc, desc, eq, inArray, isNull, lt, sql } from 'drizzle-orm';

import { db } from '@/db';
import {
  collateralCustody,
  customers,
  jobs,
  partners,
  payments,
  rentalEvents,
  rentals,
  stations,
  tenants,
  vehicleTypes,
  vehicles,
} from '@/db/schema';
import { exactPlace, placeOf } from '@/lib/places';
import {
  canOperateCounter,
  canWrite,
  partnerScope,
  stationScope,
  type Principal,
} from '@/lib/roles';
import { freeVehicles, isVehicleFree } from './availability';
import { record as recordPosition } from './positions';
import { lateFee, planFor, quote, type Quote } from './pricing';
import { newReference, pct } from './shared';
import { zoneFor } from './stations';

export type RentalStatus =
  | 'requested'
  | 'confirmed'
  | 'declined'
  | 'out'
  | 'returned'
  | 'cancelled'
  | 'no_show';

export type RentalFlow = 'online' | 'traditional';

export type Rental = {
  id: number;
  /**
   * Carried so a surface without a principal can name the operator.
   * `/r/<reference>` is the one caller that needs it: every other read is
   * already scoped by the principal it was given.
   */
  tenantId: number;
  reference: string;
  status: RentalStatus;
  flow: RentalFlow;
  pickup: 'station' | 'delivery';
  dropoff: 'station' | 'collection';
  customerId: number;
  customerName: string;
  customerPhone: string;
  stationId: number;
  stationName: string;
  vehicleTypeId: number;
  vehicleTypeName: string;
  power: 'petrol' | 'electric';
  vehicleId: number | null;
  plate: string | null;
  startAt: Date;
  dueAt: Date;
  returnedAt: Date | null;
  priceCents: number;
  depositCents: number;
  deliveryFeeCents: number;
  lateFeeCents: number;
  partnerId: number | null;
  partnerName: string | null;
  note: string;
  createdAt: Date;
  /** Money received, as the payments ledger has it. Signed. */
  takenCents: number;
  /** Physical documents still held for this rental. */
  heldDocuments: number;
};

const selection = {
  id: rentals.id,
  tenantId: rentals.tenantId,
  reference: rentals.reference,
  status: rentals.status,
  flow: rentals.flow,
  pickup: rentals.pickup,
  dropoff: rentals.dropoff,
  customerId: rentals.customerId,
  customerName: customers.name,
  customerPhone: customers.phone,
  stationId: rentals.stationId,
  stationName: stations.name,
  vehicleTypeId: rentals.vehicleTypeId,
  vehicleTypeName: vehicleTypes.name,
  power: vehicleTypes.power,
  vehicleId: rentals.vehicleId,
  plate: vehicles.plate,
  startAt: rentals.startAt,
  dueAt: rentals.dueAt,
  returnedAt: rentals.returnedAt,
  priceCents: rentals.priceCents,
  depositCents: rentals.depositCents,
  deliveryFeeCents: rentals.deliveryFeeCents,
  lateFeeCents: rentals.lateFeeCents,
  partnerId: rentals.partnerId,
  partnerName: partners.name,
  note: rentals.note,
  createdAt: rentals.createdAt,
  takenCents: sql<number>`coalesce((
    select sum(${payments.amountCents}) from ${payments}
    where ${payments.rentalId} = ${rentals.id} and ${payments.status} = 'recorded'
  ), 0)`.mapWith(Number),
  heldDocuments: sql<number>`(
    select count(*) from ${collateralCustody}
    where ${collateralCustody.rentalId} = ${rentals.id}
      and ${collateralCustody.returnedAt} is null
  )`.mapWith(Number),
} as const;

function base() {
  return db
    .select(selection)
    .from(rentals)
    .innerJoin(customers, eq(customers.id, rentals.customerId))
    .innerJoin(stations, eq(stations.id, rentals.stationId))
    .innerJoin(vehicleTypes, eq(vehicleTypes.id, rentals.vehicleTypeId))
    .leftJoin(vehicles, eq(vehicles.id, rentals.vehicleId))
    .leftJoin(partners, eq(partners.id, rentals.partnerId));
}

export type RentalFilter = {
  status?: RentalStatus | RentalStatus[];
  stationId?: number;
  vehicleId?: number;
  customerId?: number;
  /** Only rentals past their due date and not yet back. */
  overdue?: boolean;
  search?: string;
  limit?: number;
};

export async function listRentals(
  p: Principal,
  filter: RentalFilter = {},
): Promise<Rental[]> {
  const conditions = [eq(rentals.tenantId, p.tenantId)];

  const allowedStations = stationScope(p);
  if (allowedStations !== null) {
    if (allowedStations.length === 0) return [];
    conditions.push(inArray(rentals.stationId, allowedStations));
  }

  // A partner sees the rentals they referred and no others, even at a station
  // they can read availability for. Their own guests, not the station's trade.
  const allowedPartners = partnerScope(p);
  if (allowedPartners !== null) {
    if (allowedPartners.length === 0) return [];
    conditions.push(inArray(rentals.partnerId, allowedPartners));
  }

  if (filter.status) {
    const list = Array.isArray(filter.status) ? filter.status : [filter.status];
    conditions.push(inArray(rentals.status, list));
  }
  if (filter.stationId !== undefined) conditions.push(eq(rentals.stationId, filter.stationId));
  if (filter.vehicleId !== undefined) conditions.push(eq(rentals.vehicleId, filter.vehicleId));
  if (filter.customerId !== undefined) {
    conditions.push(eq(rentals.customerId, filter.customerId));
  }
  if (filter.overdue) {
    conditions.push(eq(rentals.status, 'out'));
    conditions.push(lt(rentals.dueAt, new Date()));
  }
  if (filter.search) {
    const needle = `%${filter.search.trim().toLowerCase()}%`;
    conditions.push(
      sql`(lower(${rentals.reference}) like ${needle}
        or lower(${customers.name}) like ${needle}
        or ${customers.phone} like ${needle}
        or lower(coalesce(${vehicles.plate}, '')) like ${needle})`,
    );
  }

  return base()
    .where(and(...conditions))
    .orderBy(desc(rentals.createdAt))
    .limit(filter.limit ?? 200) as Promise<Rental[]>;
}

export async function getRental(p: Principal, id: number): Promise<Rental | null> {
  const rows = await listRentals(p, { limit: 1_000_000 });
  return rows.find((r) => r.id === id) ?? null;
}

/**
 * A rental by its public reference, for the link in a confirmation message.
 *
 * No principal: the reference *is* the credential. Six characters of a
 * 29-symbol alphabet is not a secret worth much on its own, so this returns a
 * rental and its station and never the customer's documents, the operator's
 * other trade, or anything that would be worth guessing for.
 */
export async function rentalByReference(reference: string): Promise<Rental | null> {
  const rows = (await base()
    .where(eq(rentals.reference, reference.trim().toUpperCase()))
    .limit(1)) as Rental[];
  return rows[0] ?? null;
}

/** A renter's own rental, with the business it was taken from named. */
export type RenterRental = Rental & { tenantName: string; tenantSlug: string };

/**
 * Every rental a signed-in renter holds, across every business they rented from.
 *
 * No `Principal`, and deliberately not scoped by tenant. A renter is not a
 * member of anybody's business, and their rentals are spread across whichever
 * shops they used — a tourist who rents in Da Nang and then in Hoi An has rows
 * in two tenants. Scoping this by a tenant is exactly the mistake issue #2
 * reports: the renter's own auto-created tenant held none of their rentals, so
 * their rentals page was permanently empty.
 *
 * The scope is `customers.clerk_user_id`, which is the renter's own identity and
 * the tightest filter available: it can only ever return rows a shop attached to
 * *this* account, either because they were signed in when they booked or because
 * they claimed the booking afterwards with its reference and phone number.
 */
export async function rentalsForUser(
  clerkUserId: string,
  limit = 100,
): Promise<RenterRental[]> {
  const rows = (await base()
    .where(eq(customers.clerkUserId, clerkUserId))
    .orderBy(desc(rentals.createdAt))
    .limit(limit)) as Rental[];

  if (rows.length === 0) return [];

  // The business names in one query rather than one per rental. Only the name
  // and the storefront slug: those are what the storefront already publishes,
  // and a renter has no claim on anything else of the operator's row.
  const names = await db
    .select({ id: tenants.id, name: tenants.name, slug: tenants.slug })
    .from(tenants)
    .where(inArray(tenants.id, [...new Set(rows.map((r) => r.tenantId))]));

  const byId = new Map(names.map((t) => [t.id, t]));

  return rows.map((r) => ({
    ...r,
    tenantName: byId.get(r.tenantId)?.name ?? 'Unknown business',
    tenantSlug: byId.get(r.tenantId)?.slug ?? '',
  }));
}

export type RentalEvent = {
  id: number;
  kind: string;
  actorUserId: string | null;
  at: Date;
  note: string;
  odometerKm: number | null;
  fuelPct: number | null;
  chargePct: number | null;
};

/** The chain that produced the status. Oldest first: it reads as a story. */
export async function eventsOf(p: Principal, rentalId: number): Promise<RentalEvent[]> {
  const rental = await getRental(p, rentalId);
  if (!rental) return [];

  return db
    .select({
      id: rentalEvents.id,
      kind: rentalEvents.kind,
      actorUserId: rentalEvents.actorUserId,
      at: rentalEvents.at,
      note: rentalEvents.note,
      odometerKm: rentalEvents.odometerKm,
      fuelPct: rentalEvents.fuelPct,
      chargePct: rentalEvents.chargePct,
    })
    .from(rentalEvents)
    .where(
      and(eq(rentalEvents.rentalId, rentalId), eq(rentalEvents.tenantId, p.tenantId)),
    )
    .orderBy(asc(rentalEvents.at), asc(rentalEvents.id));
}

export async function paymentsOf(p: Principal, rentalId: number) {
  const rental = await getRental(p, rentalId);
  if (!rental) return [];

  return db
    .select({
      id: payments.id,
      kind: payments.kind,
      amountCents: payments.amountCents,
      method: payments.method,
      status: payments.status,
      takenBy: payments.takenBy,
      takenAt: payments.takenAt,
      reference: payments.reference,
    })
    .from(payments)
    .where(and(eq(payments.rentalId, rentalId), eq(payments.tenantId, p.tenantId)))
    .orderBy(asc(payments.takenAt));
}

export async function custodyOf(p: Principal, rentalId: number) {
  const rental = await getRental(p, rentalId);
  if (!rental) return [];

  return db
    .select({
      id: collateralCustody.id,
      documentKind: collateralCustody.documentKind,
      stationId: collateralCustody.stationId,
      takenAt: collateralCustody.takenAt,
      takenBy: collateralCustody.takenBy,
      returnedAt: collateralCustody.returnedAt,
      returnedBy: collateralCustody.returnedBy,
      note: collateralCustody.note,
    })
    .from(collateralCustody)
    .where(
      and(
        eq(collateralCustody.rentalId, rentalId),
        eq(collateralCustody.tenantId, p.tenantId),
      ),
    )
    .orderBy(asc(collateralCustody.takenAt));
}

/* ------------------------------- requesting ------------------------------- */

export type RequestInput = {
  tenantId: number;
  customerId: number;
  stationId: number;
  vehicleTypeId: number;
  flow: RentalFlow;
  pickup: 'station' | 'delivery';
  dropoff: 'station' | 'collection';
  startAt: Date;
  dueAt: Date;
  /** Required when pickup or dropoff involves an address. */
  address?: {
    address: string;
    ward?: string;
    district?: string;
    city?: string;
    latitude?: number | null;
    longitude?: number | null;
  };
  partnerId?: number | null;
  createdByUserId?: string | null;
  note?: string;
};

export type RequestResult =
  | { ok: true; rentalId: number; reference: string; quote: Quote; deliveryFeeCents: number }
  | {
      ok: false;
      reason:
        | 'bad-window'
        | 'no-plan'
        | 'no-rate-for-duration'
        | 'no-type'
        | 'address-required'
        | 'out-of-range'
        | 'none-available';
    };

/**
 * Book a rental.
 *
 * Deliberately takes a tenant id rather than a `Principal`: the usual caller is
 * a member of the public on the booking screen, who has no membership and never
 * will. Staff and partner bookings come through the same door with
 * `createdByUserId` or `partnerId` set, so there is one code path and one set of
 * invariants rather than three that drift.
 *
 * It does **not** assign a vehicle. Availability is checked, because promising
 * a machine that is not there is the one thing a booking must not do, but the
 * particular machine is chosen at confirmation — pinning the newest scooter in
 * the yard to somebody who may never arrive takes it off the market for
 * nothing.
 */
export async function request(input: RequestInput): Promise<RequestResult> {
  if (!(input.startAt instanceof Date) || Number.isNaN(input.startAt.getTime())) {
    return { ok: false, reason: 'bad-window' };
  }
  if (input.dueAt.getTime() <= input.startAt.getTime()) {
    return { ok: false, reason: 'bad-window' };
  }

  const priced = await quote(
    input.tenantId,
    input.vehicleTypeId,
    input.stationId,
    input.startAt,
    input.dueAt,
  );
  if (!priced.ok) return { ok: false, reason: priced.reason };

  const needsAddress = input.pickup === 'delivery' || input.dropoff === 'collection';
  if (needsAddress && !input.address?.address?.trim()) {
    return { ok: false, reason: 'address-required' };
  }

  // The zone is resolved with a synthetic principal for the station's own
  // tenant: a public booking has no membership, and the alternative would be a
  // second copy of the zone rule that no role check protects.
  let deliveryFeeCents = 0;
  let zoneId: number | null = null;
  if (needsAddress && input.address) {
    const match = await zoneFor(storefrontPrincipal(input.tenantId), input.stationId, input.address);
    if (match.kind === 'zone') {
      deliveryFeeCents = match.zone.feeCents;
      zoneId = match.zone.id;
    } else {
      // Out of range or unplaceable: the station does not cover it, and a
      // surcharge applied silently would be worse than saying so.
      return { ok: false, reason: 'out-of-range' };
    }
  }

  // Availability, counted rather than reserved. A request that cannot be met is
  // refused here instead of becoming a confirmation nobody can honour.
  const free = await freeVehicles(storefrontPrincipal(input.tenantId), input, {
    stationId: input.stationId,
    vehicleTypeId: input.vehicleTypeId,
  });
  if (free.length === 0) return { ok: false, reason: 'none-available' };

  return db.transaction(async (tx) => {
    const reference = await uniqueReference(tx);

    const [rental] = await tx
      .insert(rentals)
      .values({
        tenantId: input.tenantId,
        reference,
        customerId: input.customerId,
        stationId: input.stationId,
        vehicleTypeId: input.vehicleTypeId,
        flow: input.flow,
        pickup: input.pickup,
        dropoff: input.dropoff,
        status: 'requested',
        startAt: input.startAt,
        dueAt: input.dueAt,
        priceCents: priced.priceCents,
        depositCents: priced.depositCents,
        deliveryFeeCents,
        partnerId: input.partnerId ?? null,
        createdByUserId: input.createdByUserId ?? null,
        note: input.note ?? '',
      })
      .returning({ id: rentals.id });

    await tx.insert(rentalEvents).values({
      tenantId: input.tenantId,
      rentalId: rental.id,
      kind: 'requested',
      actorUserId: input.createdByUserId ?? null,
      note:
        input.flow === 'online'
          ? 'Booked online; documents to verify'
          : 'Booked; documents to be shown at the counter',
    });

    // A delivery or a collection is a job from the moment the booking is made,
    // so an unassigned one is visible on the board rather than absent from it.
    if (input.pickup === 'delivery' && input.address) {
      await tx.insert(jobs).values({
        tenantId: input.tenantId,
        rentalId: rental.id,
        kind: 'delivery',
        address: input.address.address,
        ward: input.address.ward ?? '',
        district: input.address.district ?? '',
        city: input.address.city ?? '',
        latitude: input.address.latitude ?? null,
        longitude: input.address.longitude ?? null,
        zoneId,
        feeCents: deliveryFeeCents,
        windowStart: new Date(input.startAt.getTime() - 60 * 60 * 1000),
        windowEnd: input.startAt,
        status: 'unassigned',
      });
    }
    if (input.dropoff === 'collection' && input.address) {
      await tx.insert(jobs).values({
        tenantId: input.tenantId,
        rentalId: rental.id,
        kind: 'collection',
        address: input.address.address,
        ward: input.address.ward ?? '',
        district: input.address.district ?? '',
        city: input.address.city ?? '',
        latitude: input.address.latitude ?? null,
        longitude: input.address.longitude ?? null,
        zoneId,
        // Charged once: the zone fee covers the round trip, and billing it at
        // both ends would double a figure the customer was quoted once.
        feeCents: 0,
        windowStart: input.dueAt,
        windowEnd: new Date(input.dueAt.getTime() + 60 * 60 * 1000),
        status: 'unassigned',
      });
    }

    return {
      ok: true as const,
      rentalId: rental.id,
      reference,
      quote: priced,
      deliveryFeeCents,
    };
  });
}

/* ------------------------------- confirming ------------------------------- */

/**
 * Confirm a request and put a particular machine behind it.
 *
 * The vehicle is checked free inside the transaction, not before it: two staff
 * confirming two requests at the same moment would otherwise both pass a check
 * made a second earlier and assign the same scooter.
 */
export async function confirm(
  p: Principal,
  rentalId: number,
  options: { vehicleId?: number; note?: string } = {},
): Promise<{ ok: true; vehicleId: number } | { ok: false; reason: string }> {
  if (!canOperateCounter(p)) return { ok: false, reason: 'not-allowed' };

  const rental = await getRental(p, rentalId);
  if (!rental) return { ok: false, reason: 'not-found' };
  if (rental.status !== 'requested') {
    return { ok: false, reason: `cannot confirm a rental that is ${rental.status}` };
  }

  let vehicleId = options.vehicleId;
  if (vehicleId === undefined) {
    // Longest-idle first, so the fleet wears evenly instead of the first
    // scooter in the yard doing every rental.
    const free = await freeVehicles(p, rental, {
      stationId: rental.stationId,
      vehicleTypeId: rental.vehicleTypeId,
    });
    if (free.length === 0) return { ok: false, reason: 'none-available' };
    vehicleId = free[0].id;
  }

  const free = await isVehicleFree(p.tenantId, vehicleId, rental, {
    ignoreRentalId: rentalId,
  });
  if (!free) return { ok: false, reason: 'vehicle-not-free' };

  return db.transaction(async (tx) => {
    const updated = await tx
      .update(rentals)
      .set({ status: 'confirmed', vehicleId })
      .where(
        and(
          eq(rentals.id, rentalId),
          eq(rentals.tenantId, p.tenantId),
          // The status in the WHERE clause is the lock: a second confirmation
          // of the same rental finds nothing to update and fails honestly.
          eq(rentals.status, 'requested'),
        ),
      )
      .returning({ id: rentals.id });

    if (updated.length === 0) return { ok: false as const, reason: 'already-moved' };

    await tx.insert(rentalEvents).values([
      {
        tenantId: p.tenantId,
        rentalId,
        kind: 'confirmed',
        actorUserId: p.userId,
        note: options.note ?? '',
      },
      {
        tenantId: p.tenantId,
        rentalId,
        kind: 'assigned',
        actorUserId: p.userId,
        note: `Vehicle ${vehicleId}`,
      },
    ]);

    await tx
      .update(vehicles)
      .set({ status: 'reserved' })
      .where(and(eq(vehicles.id, vehicleId!), eq(vehicles.tenantId, p.tenantId)));

    return { ok: true as const, vehicleId: vehicleId! };
  });
}

export async function decline(
  p: Principal,
  rentalId: number,
  reason: string,
): Promise<boolean> {
  if (!canOperateCounter(p)) return false;
  const rental = await getRental(p, rentalId);
  if (!rental || rental.status !== 'requested') return false;

  await db.transaction(async (tx) => {
    await tx
      .update(rentals)
      .set({ status: 'declined' })
      .where(and(eq(rentals.id, rentalId), eq(rentals.tenantId, p.tenantId)));
    await tx.insert(rentalEvents).values({
      tenantId: p.tenantId,
      rentalId,
      kind: 'declined',
      actorUserId: p.userId,
      note: reason,
    });
    await tx
      .update(jobs)
      .set({ status: 'failed', note: 'Rental declined' })
      .where(and(eq(jobs.rentalId, rentalId), inArray(jobs.status, ['unassigned', 'assigned'])));
  });
  return true;
}

/* -------------------------------- handing out ----------------------------- */

export type HandOutInput = {
  odometerKm?: number;
  fuelPct?: number;
  chargePct?: number;
  /** Physical documents taken at the counter, for the traditional flow. */
  collateral?: ('national_id' | 'driver_licence' | 'passport')[];
  note?: string;
};

/**
 * The keys change hands.
 *
 * One transaction: the event with its condition readings, the collateral taken,
 * where the machine is now, and the machine marked rented. Any of those
 * happening without the others is a state the counter cannot explain an hour
 * later.
 */
export async function handOut(
  p: Principal,
  rentalId: number,
  input: HandOutInput = {},
): Promise<{ ok: true } | { ok: false; reason: string }> {
  if (!canOperateCounter(p)) return { ok: false, reason: 'not-allowed' };

  const rental = await getRental(p, rentalId);
  if (!rental) return { ok: false, reason: 'not-found' };
  if (rental.status !== 'confirmed') {
    return { ok: false, reason: `cannot hand out a rental that is ${rental.status}` };
  }
  if (!rental.vehicleId) return { ok: false, reason: 'no-vehicle-assigned' };

  const [station] = await db
    .select({
      latitude: stations.latitude,
      longitude: stations.longitude,
      ward: stations.ward,
      district: stations.district,
      city: stations.city,
    })
    .from(stations)
    .where(eq(stations.id, rental.stationId));

  const place = exactPlace(station?.latitude, station?.longitude) ?? placeOf(station ?? {});

  return db.transaction(async (tx) => {
    const updated = await tx
      .update(rentals)
      .set({ status: 'out' })
      .where(
        and(
          eq(rentals.id, rentalId),
          eq(rentals.tenantId, p.tenantId),
          eq(rentals.status, 'confirmed'),
        ),
      )
      .returning({ id: rentals.id });
    if (updated.length === 0) return { ok: false as const, reason: 'already-moved' };

    await tx.insert(rentalEvents).values({
      tenantId: p.tenantId,
      rentalId,
      kind: 'handed_out',
      actorUserId: p.userId,
      note: input.note ?? '',
      odometerKm: input.odometerKm ?? null,
      fuelPct: pct(input.fuelPct),
      chargePct: pct(input.chargePct),
    });

    if (input.odometerKm !== undefined) {
      await tx
        .update(vehicles)
        .set({ odometerKm: input.odometerKm })
        .where(eq(vehicles.id, rental.vehicleId!));
    }

    for (const kind of input.collateral ?? []) {
      await tx.insert(collateralCustody).values({
        tenantId: p.tenantId,
        rentalId,
        documentKind: kind,
        stationId: rental.stationId,
        takenBy: p.userId,
      });
    }

    // The machine leaves from the station, and that is a position worth a row:
    // without it the trail starts wherever the first later reading happens to be.
    if (place) {
      await recordPosition(
        p.tenantId,
        {
          vehicleId: rental.vehicleId!,
          latitude: place.at[0],
          longitude: place.at[1],
          source: 'station',
          batteryPct: input.chargePct ?? null,
          rentalId,
        },
        tx,
      );
    }

    await tx
      .update(vehicles)
      .set({ status: 'rented' })
      .where(and(eq(vehicles.id, rental.vehicleId!), eq(vehicles.tenantId, p.tenantId)));

    await tx
      .update(jobs)
      .set({ status: 'done', completedAt: new Date() })
      .where(and(eq(jobs.rentalId, rentalId), eq(jobs.kind, 'delivery')));

    return { ok: true as const };
  });
}

/* --------------------------------- returning ------------------------------ */

export type ReturnInput = {
  odometerKm?: number;
  fuelPct?: number;
  chargePct?: number;
  /** Where it came back, when that is not the station it left from. */
  stationId?: number;
  damaged?: boolean;
  note?: string;
  /** Release the physical documents. True unless staff say otherwise. */
  releaseCollateral?: boolean;
};

export type ReturnResult =
  | {
      ok: true;
      lateFeeCents: number;
      hoursLate: number;
      capped: boolean;
      balanceCents: number;
    }
  | { ok: false; reason: string };

/**
 * The machine comes back.
 *
 * The late fee is computed here, from the plan in force when the rental
 * started, and banked on the rental — not recomputed on every screen that shows
 * it, which is how two screens come to disagree about what somebody owes.
 */
export async function returnRental(
  p: Principal,
  rentalId: number,
  input: ReturnInput = {},
): Promise<ReturnResult> {
  if (!canOperateCounter(p)) return { ok: false, reason: 'not-allowed' };

  const rental = await getRental(p, rentalId);
  if (!rental) return { ok: false, reason: 'not-found' };
  if (rental.status !== 'out') {
    return { ok: false, reason: `cannot return a rental that is ${rental.status}` };
  }

  const returnedAt = new Date();
  const plan = await planFor(
    p.tenantId,
    rental.vehicleTypeId,
    rental.stationId,
    rental.startAt,
  );
  const fee = plan
    ? lateFee(rental.dueAt, returnedAt, plan)
    : { hoursLate: 0, cents: 0, capped: false };

  const returnStationId = input.stationId ?? rental.stationId;
  const [station] = await db
    .select({
      latitude: stations.latitude,
      longitude: stations.longitude,
      ward: stations.ward,
      district: stations.district,
      city: stations.city,
    })
    .from(stations)
    .where(and(eq(stations.id, returnStationId), eq(stations.tenantId, p.tenantId)));

  const place = exactPlace(station?.latitude, station?.longitude) ?? placeOf(station ?? {});

  return db.transaction(async (tx) => {
    const updated = await tx
      .update(rentals)
      .set({ status: 'returned', returnedAt, lateFeeCents: fee.cents })
      .where(
        and(
          eq(rentals.id, rentalId),
          eq(rentals.tenantId, p.tenantId),
          eq(rentals.status, 'out'),
        ),
      )
      .returning({ id: rentals.id });
    if (updated.length === 0) return { ok: false as const, reason: 'already-moved' };

    await tx.insert(rentalEvents).values({
      tenantId: p.tenantId,
      rentalId,
      kind: 'returned',
      actorUserId: p.userId,
      at: returnedAt,
      note:
        fee.hoursLate > 0
          ? `${fee.hoursLate} h late${fee.capped ? ', fee capped at the daily rate' : ''}`
          : (input.note ?? ''),
      odometerKm: input.odometerKm ?? null,
      fuelPct: pct(input.fuelPct),
      chargePct: pct(input.chargePct),
    });

    if (input.damaged) {
      await tx.insert(rentalEvents).values({
        tenantId: p.tenantId,
        rentalId,
        kind: 'damaged',
        actorUserId: p.userId,
        at: returnedAt,
        note: input.note ?? 'Damage recorded at return',
      });
    }

    if (rental.vehicleId) {
      if (input.odometerKm !== undefined) {
        await tx
          .update(vehicles)
          .set({ odometerKm: input.odometerKm })
          .where(eq(vehicles.id, rental.vehicleId));
      }

      if (place) {
        await recordPosition(
          p.tenantId,
          {
            vehicleId: rental.vehicleId,
            latitude: place.at[0],
            longitude: place.at[1],
            source: 'station',
            batteryPct: input.chargePct ?? null,
            rentalId,
          },
          tx,
        );
      }

      // Damaged goes to maintenance rather than back on the road: a machine
      // somebody has just reported damage on is not availability.
      await tx
        .update(vehicles)
        .set({
          status: input.damaged ? 'maintenance' : 'available',
          ...(returnStationId !== rental.stationId
            ? { homeStationId: returnStationId }
            : {}),
        })
        .where(eq(vehicles.id, rental.vehicleId));
    }

    if (input.releaseCollateral !== false) {
      await tx
        .update(collateralCustody)
        .set({ returnedAt, returnedBy: p.userId })
        .where(
          and(
            eq(collateralCustody.rentalId, rentalId),
            isNull(collateralCustody.returnedAt),
          ),
        );
    }

    await tx
      .update(jobs)
      .set({ status: 'done', completedAt: returnedAt })
      .where(
        and(
          eq(jobs.rentalId, rentalId),
          eq(jobs.kind, 'collection'),
          inArray(jobs.status, ['unassigned', 'assigned', 'en_route']),
        ),
      );

    const owed =
      rental.priceCents + rental.deliveryFeeCents + fee.cents - rental.takenCents;

    return {
      ok: true as const,
      lateFeeCents: fee.cents,
      hoursLate: fee.hoursLate,
      capped: fee.capped,
      balanceCents: owed,
    };
  });
}

/* --------------------------------- extending ------------------------------ */

/**
 * Push the due date out, and reprice from the start.
 *
 * Repriced as one longer rental rather than the original plus an extension,
 * because the brackets are not additive: three days then four more is a week,
 * and charging it as two part-weeks would overcharge somebody for staying
 * longer.
 */
export async function extend(
  p: Principal,
  rentalId: number,
  newDueAt: Date,
): Promise<{ ok: true; priceCents: number } | { ok: false; reason: string }> {
  if (!canOperateCounter(p)) return { ok: false, reason: 'not-allowed' };

  const rental = await getRental(p, rentalId);
  if (!rental) return { ok: false, reason: 'not-found' };
  if (rental.status !== 'out' && rental.status !== 'confirmed') {
    return { ok: false, reason: `cannot extend a rental that is ${rental.status}` };
  }
  if (newDueAt.getTime() <= rental.dueAt.getTime()) {
    return { ok: false, reason: 'not-later' };
  }

  if (rental.vehicleId) {
    const free = await isVehicleFree(
      p.tenantId,
      rental.vehicleId,
      { startAt: rental.dueAt, dueAt: newDueAt },
      { ignoreRentalId: rentalId },
    );
    if (!free) return { ok: false, reason: 'vehicle-promised-to-someone-else' };
  }

  const priced = await quote(
    p.tenantId,
    rental.vehicleTypeId,
    rental.stationId,
    rental.startAt,
    newDueAt,
  );
  if (!priced.ok) return { ok: false, reason: priced.reason };

  await db.transaction(async (tx) => {
    await tx
      .update(rentals)
      .set({ dueAt: newDueAt, priceCents: priced.priceCents })
      .where(and(eq(rentals.id, rentalId), eq(rentals.tenantId, p.tenantId)));

    await tx.insert(rentalEvents).values({
      tenantId: p.tenantId,
      rentalId,
      kind: 'extended',
      actorUserId: p.userId,
      note: `Due ${newDueAt.toISOString()}; repriced as one rental of ${priced.hours} h`,
    });

    await tx
      .update(jobs)
      .set({ windowStart: newDueAt, windowEnd: new Date(newDueAt.getTime() + 3_600_000) })
      .where(and(eq(jobs.rentalId, rentalId), eq(jobs.kind, 'collection')));
  });

  return { ok: true, priceCents: priced.priceCents };
}

/* ------------------------- cancelling and no-shows ------------------------ */

export async function cancel(
  p: Principal,
  rentalId: number,
  reason: string,
): Promise<boolean> {
  if (!canOperateCounter(p)) return false;
  return close(p, rentalId, 'cancelled', reason);
}

export async function markNoShow(
  p: Principal,
  rentalId: number,
  reason = 'Did not arrive',
): Promise<boolean> {
  if (!canOperateCounter(p)) return false;
  return close(p, rentalId, 'no_show', reason);
}

/** Shared ending for the two ways a rental stops without a vehicle going out. */
async function close(
  p: Principal,
  rentalId: number,
  status: 'cancelled' | 'no_show',
  reason: string,
): Promise<boolean> {
  const rental = await getRental(p, rentalId);
  if (!rental) return false;
  if (rental.status === 'out') return false;
  if (rental.status === 'returned') return false;

  await db.transaction(async (tx) => {
    await tx
      .update(rentals)
      .set({ status })
      .where(and(eq(rentals.id, rentalId), eq(rentals.tenantId, p.tenantId)));

    await tx.insert(rentalEvents).values({
      tenantId: p.tenantId,
      rentalId,
      kind: status === 'cancelled' ? 'cancelled' : 'no_show',
      actorUserId: p.userId,
      note: reason,
    });

    // The machine was reserved and nobody came: give it back to the fleet.
    if (rental.vehicleId) {
      await tx
        .update(vehicles)
        .set({ status: 'available' })
        .where(
          and(
            eq(vehicles.id, rental.vehicleId),
            eq(vehicles.tenantId, p.tenantId),
            eq(vehicles.status, 'reserved'),
          ),
        );
    }

    await tx
      .update(jobs)
      .set({ status: 'failed', note: reason })
      .where(
        and(eq(jobs.rentalId, rentalId), inArray(jobs.status, ['unassigned', 'assigned'])),
      );
  });

  return true;
}

/* --------------------------------- money ---------------------------------- */

/**
 * Record money taken, or given back.
 *
 * Signed: a refund or a released deposit is negative, so summing the column
 * gives what the rental actually took. Nothing here charges a card — the
 * 'online' method is the seam a processor writes through when
 * `renter-online-payments` is switched on.
 */
export async function recordPayment(
  p: Principal,
  rentalId: number,
  input: {
    kind: 'deposit' | 'balance' | 'refund' | 'late_fee';
    amountCents: number;
    method?: 'cash' | 'card' | 'transfer' | 'online';
    reference?: string;
  },
): Promise<number | null> {
  if (!canOperateCounter(p)) return null;
  const rental = await getRental(p, rentalId);
  if (!rental) return null;

  const signed =
    input.kind === 'refund' ? -Math.abs(input.amountCents) : Math.abs(input.amountCents);

  const [row] = await db
    .insert(payments)
    .values({
      tenantId: p.tenantId,
      rentalId,
      kind: input.kind,
      amountCents: signed,
      method: input.method ?? 'cash',
      status: 'recorded',
      takenBy: p.userId,
      reference: input.reference ?? '',
    })
    .returning({ id: payments.id });

  return row?.id ?? null;
}

/**
 * What a rental is worth and what is still owed.
 *
 * The deposit is held, not earned: it is shown apart from revenue because
 * counting it as takings overstates every day's figures and then has to be
 * taken back out when it is returned.
 */
export function balanceOf(rental: Rental): {
  chargeCents: number;
  takenCents: number;
  owedCents: number;
  depositHeldCents: number;
} {
  const chargeCents = rental.priceCents + rental.deliveryFeeCents + rental.lateFeeCents;
  return {
    chargeCents,
    takenCents: rental.takenCents,
    owedCents: chargeCents - rental.takenCents,
    depositHeldCents: rental.status === 'returned' ? 0 : rental.depositCents,
  };
}

/* --------------------------------- helpers -------------------------------- */

/**
 * A principal standing in for the public on a storefront.
 *
 * The booking flow has no membership and must still read through the same
 * scoped functions as everything else, so it is given a principal with
 * tenant-wide read scope — a storefront shows every station the operator
 * publishes, not a subset somebody assigned — and the `storefront` flag, which
 * makes every capability helper in `src/lib/roles.ts` refuse it.
 *
 * That refusal is structural rather than a convention: a mistake that passed
 * this principal to `confirm` or `createVehicle` is turned down by the same
 * check that turns down a courier, so there is nothing here to remember.
 */
export function storefrontPrincipal(tenantId: number): Principal {
  return {
    userId: 'storefront',
    tenantId,
    membershipId: 0,
    role: 'admin',
    assignedStationIds: [],
    assignedPartnerIds: [],
    storefront: true,
  };
}

/** A reference nobody is using. The unique index is what actually decides. */
async function uniqueReference(tx: Pick<typeof db, 'select'>): Promise<string> {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const candidate = newReference();
    const [clash] = await tx
      .select({ id: rentals.id })
      .from(rentals)
      .where(eq(rentals.reference, candidate))
      .limit(1);
    if (!clash) return candidate;
  }
  throw new Error('Could not find a free rental reference in eight attempts');
}
