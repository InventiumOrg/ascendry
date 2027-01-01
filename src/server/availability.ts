/**
 * What is free, and why something is not.
 *
 * Availability is a query, never a table. A vehicle is free for a window when
 * three things hold:
 *
 * 1. no rental still holding it overlaps the window,
 * 2. no maintenance job is open on it, and its status is not out of play,
 * 3. if it is electric, its last reported charge is at or above its type's
 *    `min_charge_pct` — a bike at 8% is not availability, it is a complaint
 *    waiting to happen.
 *
 * The rule exists here once. A second copy on the booking screen would be the
 * copy that drifts, and the symptom would be a customer promised a machine that
 * is on a ramp.
 */

import { and, eq, inArray, isNull, lt, gt, or, sql } from 'drizzle-orm';

import { db } from '@/db';
import {
  HOLDING_STATUSES,
  maintenanceJobs,
  rentals,
  stations,
  vehiclePositions,
  vehicleTypes,
  vehicles,
} from '@/db/schema';
import { stationScope, type Principal } from '@/lib/roles';

import { asDate } from './shared';

export type Window = { startAt: Date; dueAt: Date };

/** Why a particular machine could not be offered. For the operator, not the renter. */
export type Unavailable = {
  vehicleId: number;
  plate: string | null;
  reason: 'booked' | 'out-of-play' | 'maintenance' | 'low-charge';
  /** For 'low-charge': what it last reported, against what its type needs. */
  detail?: string;
};

export type TypeAvailability = {
  stationId: number;
  stationName: string;
  vehicleTypeId: number;
  vehicleTypeName: string;
  class: string;
  power: 'petrol' | 'electric';
  licenceRequired: boolean;
  licenceClass: string;
  depositCents: number;
  /** Machines of this type at this station that are free for the window. */
  available: number;
  /** Live machines of this type at this station, whatever their state. */
  fleet: number;
};

/**
 * The ids of every vehicle free for a window, from a candidate set.
 *
 * Takes the candidates rather than fetching them, so the caller's scope has
 * already been applied and this function cannot widen it.
 */
function overlapsWindow(w: Window) {
  // Half-open intervals: a rental due at 09:00 and one starting at 09:00 do not
  // overlap, because the machine is back before the next one leaves. Using
  // closed intervals would lose the operator one slot per handover, every day.
  return and(
    inArray(rentals.status, [...HOLDING_STATUSES]),
    lt(rentals.startAt, w.dueAt),
    gt(rentals.dueAt, w.startAt),
  );
}

/** The latest reported charge per vehicle, as a scalar subquery. */
const lastChargePct = sql<number | null>`(
  select p.battery_pct from vehicle_positions p
  where p.vehicle_id = ${vehicles.id} and p.battery_pct is not null
  order by p.recorded_at desc limit 1
)`;

/**
 * How many of each type are free at each station for a window.
 *
 * This is what the browse screen reads and what the partner surface reads. It
 * answers in counts rather than machines, because a renter chooses a kind of
 * scooter and the particular one is assigned at confirmation.
 */
export async function availabilityByType(
  p: Principal,
  window: Window,
  filter: { stationId?: number; vehicleTypeId?: number } = {},
): Promise<TypeAvailability[]> {
  const allowed = stationScope(p);
  const conditions = [
    eq(vehicles.tenantId, p.tenantId),
    sql`${vehicles.status} <> 'retired'`,
  ];
  if (allowed !== null) {
    if (allowed.length === 0) return [];
    conditions.push(inArray(vehicles.homeStationId, allowed));
  }
  if (filter.stationId !== undefined) {
    conditions.push(eq(vehicles.homeStationId, filter.stationId));
  }
  if (filter.vehicleTypeId !== undefined) {
    conditions.push(eq(vehicles.typeId, filter.vehicleTypeId));
  }

  const freeExpression = sql<number>`count(*) filter (where
    ${vehicles.status} not in ('maintenance', 'in_transit', 'retired')
    and not exists (
      select 1 from ${rentals}
      where ${rentals.vehicleId} = ${vehicles.id}
        and ${rentals.status} in ('requested', 'confirmed', 'out')
        and ${rentals.startAt} < ${window.dueAt}
        and ${rentals.dueAt} > ${window.startAt}
    )
    and not exists (
      select 1 from ${maintenanceJobs}
      where ${maintenanceJobs.vehicleId} = ${vehicles.id}
        and ${maintenanceJobs.openedAt} is not null
        and ${maintenanceJobs.closedAt} is null
    )
    and (
      ${vehicleTypes.power} <> 'electric'
      or coalesce(${lastChargePct}, 100) >= ${vehicleTypes.minChargePct}
    )
  )`.mapWith(Number);

  return db
    .select({
      stationId: vehicles.homeStationId,
      stationName: stations.name,
      vehicleTypeId: vehicles.typeId,
      vehicleTypeName: vehicleTypes.name,
      class: vehicleTypes.class,
      power: vehicleTypes.power,
      licenceRequired: vehicleTypes.licenceRequired,
      licenceClass: vehicleTypes.licenceClass,
      depositCents: vehicleTypes.depositCents,
      available: freeExpression,
      fleet: sql<number>`count(*)`.mapWith(Number),
    })
    .from(vehicles)
    .innerJoin(vehicleTypes, eq(vehicleTypes.id, vehicles.typeId))
    .innerJoin(stations, eq(stations.id, vehicles.homeStationId))
    .where(and(...conditions))
    .groupBy(
      vehicles.homeStationId,
      stations.name,
      vehicles.typeId,
      vehicleTypes.name,
      vehicleTypes.class,
      vehicleTypes.power,
      vehicleTypes.licenceRequired,
      vehicleTypes.licenceClass,
      vehicleTypes.depositCents,
    )
    .orderBy(stations.name, vehicleTypes.name) as Promise<TypeAvailability[]>;
}

/**
 * The particular machines free for a window, for assignment at confirmation.
 *
 * Ordered by the one that has been idle longest, so the fleet wears evenly
 * rather than the first scooter in the yard doing every rental. Idleness is read
 * from the ledger — the oldest last-reported movement — because that is the only
 * record of when a machine last did anything.
 */
export async function freeVehicles(
  p: Principal,
  window: Window,
  filter: { stationId: number; vehicleTypeId: number },
): Promise<{ id: number; plate: string | null; lastMovedAt: Date | null }[]> {
  const allowed = stationScope(p);
  if (allowed !== null && !allowed.includes(filter.stationId)) return [];

  // `.mapWith(asDate)` is not decoration: without it this fragment arrives as
  // the string Postgres sent, and the confirm form calls `.toISOString()` on
  // it in the browser. Drizzle reads a `Date` off a column's type, and a raw
  // fragment has no column.
  const lastMoved = sql<Date | null>`(
    select max(p.recorded_at) from vehicle_positions p where p.vehicle_id = ${vehicles.id}
  )`.mapWith(asDate);

  return db
    .select({ id: vehicles.id, plate: vehicles.plate, lastMovedAt: lastMoved })
    .from(vehicles)
    .innerJoin(vehicleTypes, eq(vehicleTypes.id, vehicles.typeId))
    .where(
      and(
        eq(vehicles.tenantId, p.tenantId),
        eq(vehicles.homeStationId, filter.stationId),
        eq(vehicles.typeId, filter.vehicleTypeId),
        sql`${vehicles.status} not in ('maintenance', 'in_transit', 'retired')`,
        sql`not exists (
          select 1 from ${rentals}
          where ${rentals.vehicleId} = ${vehicles.id}
            and ${rentals.status} in ('requested', 'confirmed', 'out')
            and ${rentals.startAt} < ${window.dueAt}
            and ${rentals.dueAt} > ${window.startAt}
        )`,
        sql`not exists (
          select 1 from ${maintenanceJobs}
          where ${maintenanceJobs.vehicleId} = ${vehicles.id}
            and ${maintenanceJobs.openedAt} is not null
            and ${maintenanceJobs.closedAt} is null
        )`,
        sql`(
          ${vehicleTypes.power} <> 'electric'
          or coalesce(${lastChargePct}, 100) >= ${vehicleTypes.minChargePct}
        )`,
      ),
    )
    .orderBy(sql`${lastMoved} asc nulls first`);
}

/**
 * Why each machine of a type at a station could not be offered.
 *
 * The counter asks this when a customer is standing there and the screen says
 * none are free. "Four booked, one on a ramp, one at 11%" is an answer somebody
 * can act on; "0 available" is not.
 */
export async function whyUnavailable(
  p: Principal,
  window: Window,
  filter: { stationId: number; vehicleTypeId: number },
): Promise<Unavailable[]> {
  const allowed = stationScope(p);
  if (allowed !== null && !allowed.includes(filter.stationId)) return [];

  const rows = await db
    .select({
      vehicleId: vehicles.id,
      plate: vehicles.plate,
      status: vehicles.status,
      power: vehicleTypes.power,
      minChargePct: vehicleTypes.minChargePct,
      chargePct: lastChargePct,
      booked: sql<boolean>`exists (
        select 1 from ${rentals}
        where ${rentals.vehicleId} = ${vehicles.id}
          and ${rentals.status} in ('requested', 'confirmed', 'out')
          and ${rentals.startAt} < ${window.dueAt}
          and ${rentals.dueAt} > ${window.startAt}
      )`,
      inMaintenance: sql<boolean>`exists (
        select 1 from ${maintenanceJobs}
        where ${maintenanceJobs.vehicleId} = ${vehicles.id}
          and ${maintenanceJobs.openedAt} is not null
          and ${maintenanceJobs.closedAt} is null
      )`,
    })
    .from(vehicles)
    .innerJoin(vehicleTypes, eq(vehicleTypes.id, vehicles.typeId))
    .where(
      and(
        eq(vehicles.tenantId, p.tenantId),
        eq(vehicles.homeStationId, filter.stationId),
        eq(vehicles.typeId, filter.vehicleTypeId),
        sql`${vehicles.status} <> 'retired'`,
      ),
    );

  const out: Unavailable[] = [];
  for (const r of rows) {
    if (r.booked) {
      out.push({ vehicleId: r.vehicleId, plate: r.plate, reason: 'booked' });
    } else if (r.inMaintenance) {
      out.push({ vehicleId: r.vehicleId, plate: r.plate, reason: 'maintenance' });
    } else if (r.status === 'maintenance' || r.status === 'in_transit') {
      out.push({ vehicleId: r.vehicleId, plate: r.plate, reason: 'out-of-play' });
    } else if (
      r.power === 'electric' &&
      r.chargePct != null &&
      r.chargePct < r.minChargePct
    ) {
      out.push({
        vehicleId: r.vehicleId,
        plate: r.plate,
        reason: 'low-charge',
        detail: `${r.chargePct}% against ${r.minChargePct}% needed`,
      });
    }
  }
  return out;
}

/**
 * Whether one named machine is free for a window.
 *
 * Used when staff pick a vehicle by hand rather than letting assignment choose,
 * and by the hand-out step as a last check before the keys change hands.
 */
export async function isVehicleFree(
  tenantId: number,
  vehicleId: number,
  window: Window,
  options: { ignoreRentalId?: number } = {},
): Promise<boolean> {
  const clashConditions = [
    eq(rentals.tenantId, tenantId),
    eq(rentals.vehicleId, vehicleId),
    overlapsWindow(window)!,
  ];
  if (options.ignoreRentalId !== undefined) {
    // Extending a rental must not find itself in the way.
    clashConditions.push(sql`${rentals.id} <> ${options.ignoreRentalId}`);
  }

  const [clash] = await db
    .select({ id: rentals.id })
    .from(rentals)
    .where(and(...clashConditions))
    .limit(1);
  if (clash) return false;

  const [blocked] = await db
    .select({ id: maintenanceJobs.id })
    .from(maintenanceJobs)
    .where(
      and(
        eq(maintenanceJobs.vehicleId, vehicleId),
        sql`${maintenanceJobs.openedAt} is not null`,
        isNull(maintenanceJobs.closedAt),
      ),
    )
    .limit(1);

  return !blocked;
}
