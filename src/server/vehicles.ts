/**
 * The fleet: the machines, and the kinds of machine.
 *
 * `status` is written by the transactions that earn it — confirming a rental
 * reserves, hand-out rents, return frees, opening a maintenance job takes a
 * vehicle out of play. `setStatus` is exported for those callers and is not
 * reachable from a form, because a status somebody typed disagrees with the
 * ledger by lunchtime.
 */

import { and, asc, count, desc, eq, inArray, isNull, sql } from 'drizzle-orm';

import { db } from '@/db';
import {
  maintenanceJobs,
  stations,
  vehiclePositions,
  vehicleTypes,
  vehicles,
} from '@/db/schema';
import { canWrite, stationScope, type Principal } from '@/lib/roles';

export type VehicleStatus =
  | 'available'
  | 'reserved'
  | 'rented'
  | 'in_transit'
  | 'maintenance'
  | 'retired';

export type VehicleType = {
  id: number;
  name: string;
  class: 'motorbike' | 'escooter' | 'ebike';
  power: 'petrol' | 'electric';
  licenceRequired: boolean;
  licenceClass: string;
  engineCc: number | null;
  depositCents: number;
  helmetCount: number;
  minChargePct: number;
  /** How many live machines are of this type, for the type list. */
  fleetSize: number;
};

export type Vehicle = {
  id: number;
  typeId: number;
  typeName: string;
  class: string;
  power: 'petrol' | 'electric';
  homeStationId: number;
  stationName: string;
  plate: string | null;
  vin: string;
  status: VehicleStatus;
  odometerKm: number;
  registrationExpiresAt: string | null;
  insuranceExpiresAt: string | null;
  tagId: string | null;
  note: string;
  /** From the position ledger, never a stored column. Null when never reported. */
  latitude: number | null;
  longitude: number | null;
  positionSource: string | null;
  positionAt: Date | null;
  batteryPct: number | null;
  /** True while a maintenance job is open on it. */
  inMaintenance: boolean;
};

/* ------------------------------- the types -------------------------------- */

export async function listVehicleTypes(p: Principal): Promise<VehicleType[]> {
  const rows = await db
    .select({
      id: vehicleTypes.id,
      name: vehicleTypes.name,
      class: vehicleTypes.class,
      power: vehicleTypes.power,
      licenceRequired: vehicleTypes.licenceRequired,
      licenceClass: vehicleTypes.licenceClass,
      engineCc: vehicleTypes.engineCc,
      depositCents: vehicleTypes.depositCents,
      helmetCount: vehicleTypes.helmetCount,
      minChargePct: vehicleTypes.minChargePct,
      fleetSize: sql<number>`(
        select count(*) from ${vehicles}
        where ${vehicles.typeId} = ${vehicleTypes.id} and ${vehicles.status} <> 'retired'
      )`.mapWith(Number),
    })
    .from(vehicleTypes)
    .where(eq(vehicleTypes.tenantId, p.tenantId))
    .orderBy(asc(vehicleTypes.name));

  return rows as VehicleType[];
}

export async function createVehicleType(
  p: Principal,
  input: {
    name: string;
    class: string;
    power: string;
    licenceRequired?: boolean;
    licenceClass?: string;
    engineCc?: number | null;
    depositCents?: number;
    helmetCount?: number;
    minChargePct?: number;
  },
): Promise<number | null> {
  if (!canWrite(p)) return null;
  const [row] = await db
    .insert(vehicleTypes)
    .values({
      tenantId: p.tenantId,
      name: input.name.trim(),
      class: input.class,
      power: input.power,
      // A petrol machine always needs a licence; an electric one is the caller's
      // call, because a 250 W bicycle-shaped thing and a 4 kW scooter are both
      // "electric" and the law treats them differently.
      licenceRequired: input.licenceRequired ?? input.power === 'petrol',
      licenceClass: input.licenceClass ?? '',
      engineCc: input.power === 'electric' ? null : (input.engineCc ?? null),
      depositCents: input.depositCents ?? 0,
      helmetCount: input.helmetCount ?? 1,
      minChargePct: input.power === 'electric' ? (input.minChargePct ?? 20) : 0,
    })
    .returning({ id: vehicleTypes.id });
  return row?.id ?? null;
}

/* ------------------------------ the machines ------------------------------ */

/**
 * The latest position per vehicle, as a lateral join.
 *
 * Lateral and not five scalar subqueries, which is what the first version of
 * this was: each of those is its own index lookup, so the row's coordinates,
 * source, time and charge cost five walks of the same index to fetch one row.
 * `distinct on` over the whole ledger would be worse again — it reads every
 * reading ever taken and throws nearly all of it away.
 *
 * The ledger is the only source. There is no current-position column to read
 * instead, by design.
 */
function latestPositionFor(tenantId: number) {
  return db
    .select({
      vehicleId: vehiclePositions.vehicleId,
      latitude: vehiclePositions.latitude,
      longitude: vehiclePositions.longitude,
      source: vehiclePositions.source,
      recordedAt: vehiclePositions.recordedAt,
      batteryPct: vehiclePositions.batteryPct,
    })
    .from(vehiclePositions)
    .where(
      and(
        eq(vehiclePositions.tenantId, tenantId),
        eq(vehiclePositions.vehicleId, sql`${vehicles.id}`),
      ),
    )
    .orderBy(desc(vehiclePositions.recordedAt))
    .limit(1)
    .as('latest_position');
}

export async function listVehicles(
  p: Principal,
  filter: { stationId?: number; typeId?: number; status?: string; search?: string } = {},
): Promise<Vehicle[]> {
  const allowed = stationScope(p);
  const conditions = [eq(vehicles.tenantId, p.tenantId)];

  if (allowed !== null) {
    if (allowed.length === 0) return [];
    conditions.push(inArray(vehicles.homeStationId, allowed));
  }
  if (filter.stationId !== undefined) {
    conditions.push(eq(vehicles.homeStationId, filter.stationId));
  }
  if (filter.typeId !== undefined) conditions.push(eq(vehicles.typeId, filter.typeId));
  if (filter.status) conditions.push(eq(vehicles.status, filter.status));
  if (filter.search) {
    const needle = `%${filter.search.trim().toLowerCase()}%`;
    conditions.push(
      sql`(lower(coalesce(${vehicles.plate}, '')) like ${needle}
        or lower(${vehicles.vin}) like ${needle}
        or lower(${vehicles.note}) like ${needle})`,
    );
  }

  const latest = latestPositionFor(p.tenantId);

  const rows = await db
    .select({
      id: vehicles.id,
      typeId: vehicles.typeId,
      typeName: vehicleTypes.name,
      class: vehicleTypes.class,
      power: vehicleTypes.power,
      homeStationId: vehicles.homeStationId,
      stationName: stations.name,
      plate: vehicles.plate,
      vin: vehicles.vin,
      status: vehicles.status,
      odometerKm: vehicles.odometerKm,
      registrationExpiresAt: vehicles.registrationExpiresAt,
      insuranceExpiresAt: vehicles.insuranceExpiresAt,
      tagId: vehicles.tagId,
      note: vehicles.note,
      latitude: latest.latitude,
      longitude: latest.longitude,
      positionSource: latest.source,
      positionAt: latest.recordedAt,
      batteryPct: latest.batteryPct,
      inMaintenance: sql<boolean>`exists (
        select 1 from ${maintenanceJobs}
        where ${maintenanceJobs.vehicleId} = ${vehicles.id}
          and ${maintenanceJobs.openedAt} is not null
          and ${maintenanceJobs.closedAt} is null
      )`,
    })
    .from(vehicles)
    .innerJoin(vehicleTypes, eq(vehicleTypes.id, vehicles.typeId))
    .innerJoin(stations, eq(stations.id, vehicles.homeStationId))
    .leftJoinLateral(latest, sql`true`)
    .where(and(...conditions))
    .orderBy(asc(stations.name), sql`${vehicles.plate} asc nulls last`, asc(vehicles.id));

  return rows as Vehicle[];
}

export async function getVehicle(p: Principal, id: number): Promise<Vehicle | null> {
  const rows = await listVehicles(p);
  return rows.find((v) => v.id === id) ?? null;
}

export async function createVehicle(
  p: Principal,
  input: {
    typeId: number;
    homeStationId: number;
    plate?: string;
    vin?: string;
    odometerKm?: number;
    registrationExpiresAt?: string | null;
    insuranceExpiresAt?: string | null;
    tagId?: string | null;
    note?: string;
  },
): Promise<number | null> {
  if (!canWrite(p)) return null;

  // Both parents must belong to the caller's tenant and scope, or a guessed id
  // would attach a machine to another business's station.
  const allowed = stationScope(p);
  if (allowed !== null && !allowed.includes(input.homeStationId)) return null;

  const [station] = await db
    .select({ id: stations.id })
    .from(stations)
    .where(and(eq(stations.id, input.homeStationId), eq(stations.tenantId, p.tenantId)));
  if (!station) return null;

  const [type] = await db
    .select({ id: vehicleTypes.id })
    .from(vehicleTypes)
    .where(and(eq(vehicleTypes.id, input.typeId), eq(vehicleTypes.tenantId, p.tenantId)));
  if (!type) return null;

  const [row] = await db
    .insert(vehicles)
    .values({
      tenantId: p.tenantId,
      typeId: input.typeId,
      homeStationId: input.homeStationId,
      plate: (input.plate ?? '').trim().toUpperCase() || null,
      vin: (input.vin ?? '').trim(),
      odometerKm: input.odometerKm ?? 0,
      registrationExpiresAt: input.registrationExpiresAt ?? null,
      insuranceExpiresAt: input.insuranceExpiresAt ?? null,
      tagId: input.tagId?.trim() || null,
      note: input.note ?? '',
    })
    .returning({ id: vehicles.id });

  return row?.id ?? null;
}

export async function updateVehicle(
  p: Principal,
  id: number,
  input: {
    typeId?: number;
    homeStationId?: number;
    plate?: string;
    vin?: string;
    odometerKm?: number;
    registrationExpiresAt?: string | null;
    insuranceExpiresAt?: string | null;
    tagId?: string | null;
    note?: string;
  },
): Promise<boolean> {
  if (!canWrite(p)) return false;
  const existing = await getVehicle(p, id);
  if (!existing) return false;

  if (input.homeStationId !== undefined) {
    const allowed = stationScope(p);
    if (allowed !== null && !allowed.includes(input.homeStationId)) return false;
  }

  const updated = await db
    .update(vehicles)
    .set({
      ...(input.typeId !== undefined ? { typeId: input.typeId } : {}),
      ...(input.homeStationId !== undefined
        ? { homeStationId: input.homeStationId }
        : {}),
      ...(input.plate !== undefined
        ? { plate: input.plate.trim().toUpperCase() || null }
        : {}),
      ...(input.vin !== undefined ? { vin: input.vin.trim() } : {}),
      ...(input.odometerKm !== undefined ? { odometerKm: input.odometerKm } : {}),
      ...(input.registrationExpiresAt !== undefined
        ? { registrationExpiresAt: input.registrationExpiresAt }
        : {}),
      ...(input.insuranceExpiresAt !== undefined
        ? { insuranceExpiresAt: input.insuranceExpiresAt }
        : {}),
      ...(input.tagId !== undefined ? { tagId: input.tagId?.trim() || null } : {}),
      ...(input.note !== undefined ? { note: input.note } : {}),
    })
    .where(and(eq(vehicles.id, id), eq(vehicles.tenantId, p.tenantId)))
    .returning({ id: vehicles.id });

  return updated.length > 0;
}

/**
 * Take a machine out of the fleet for good.
 *
 * Retired rather than deleted: its rentals, positions and maintenance happened,
 * and a foreign key that cascades them away would quietly rewrite last
 * quarter's revenue.
 */
export async function retireVehicle(p: Principal, id: number): Promise<boolean> {
  if (!canWrite(p)) return false;
  const existing = await getVehicle(p, id);
  if (!existing) return false;
  // A machine that is out with a customer, or promised to one, cannot be
  // retired from under them.
  if (existing.status === 'rented' || existing.status === 'reserved') return false;

  const updated = await db
    .update(vehicles)
    .set({ status: 'retired', retiredAt: new Date() })
    .where(and(eq(vehicles.id, id), eq(vehicles.tenantId, p.tenantId)))
    .returning({ id: vehicles.id });
  return updated.length > 0;
}

/**
 * Move a vehicle's status. For the transactions that earn it, not for a form.
 *
 * Takes an optional transaction so a caller can set the status in the same
 * transaction as the event that justifies it; the two must not be separable.
 */
export async function setStatus(
  tenantId: number,
  vehicleId: number,
  status: VehicleStatus,
  tx: Pick<typeof db, 'update'> = db,
): Promise<void> {
  await tx
    .update(vehicles)
    .set({ status })
    .where(and(eq(vehicles.id, vehicleId), eq(vehicles.tenantId, tenantId)));
}

/* ----------------------------- maintenance ------------------------------- */

export type MaintenanceJob = {
  id: number;
  vehicleId: number;
  plate: string | null;
  typeName: string;
  stationName: string;
  kind: string;
  reason: string;
  dueAt: Date | null;
  dueOdometerKm: number | null;
  openedAt: Date | null;
  closedAt: Date | null;
  costCents: number;
  note: string;
  /** The vehicle's distance now, so "due at 12,000 km" can be read against it. */
  odometerKm: number;
};

export async function listMaintenance(
  p: Principal,
  filter: { open?: boolean } = {},
): Promise<MaintenanceJob[]> {
  const allowed = stationScope(p);
  const conditions = [eq(maintenanceJobs.tenantId, p.tenantId)];
  if (allowed !== null) {
    if (allowed.length === 0) return [];
    conditions.push(inArray(vehicles.homeStationId, allowed));
  }
  if (filter.open === true) conditions.push(isNull(maintenanceJobs.closedAt));

  return db
    .select({
      id: maintenanceJobs.id,
      vehicleId: maintenanceJobs.vehicleId,
      plate: vehicles.plate,
      typeName: vehicleTypes.name,
      stationName: stations.name,
      kind: maintenanceJobs.kind,
      reason: maintenanceJobs.reason,
      dueAt: maintenanceJobs.dueAt,
      dueOdometerKm: maintenanceJobs.dueOdometerKm,
      openedAt: maintenanceJobs.openedAt,
      closedAt: maintenanceJobs.closedAt,
      costCents: maintenanceJobs.costCents,
      note: maintenanceJobs.note,
      odometerKm: vehicles.odometerKm,
    })
    .from(maintenanceJobs)
    .innerJoin(vehicles, eq(vehicles.id, maintenanceJobs.vehicleId))
    .innerJoin(vehicleTypes, eq(vehicleTypes.id, vehicles.typeId))
    .innerJoin(stations, eq(stations.id, vehicles.homeStationId))
    .where(and(...conditions))
    .orderBy(desc(maintenanceJobs.openedAt), asc(maintenanceJobs.dueAt));
}

/**
 * Open or schedule maintenance.
 *
 * Opening it now takes the vehicle out of play in the same transaction, because
 * a machine on a ramp that still reads as available will be promised to
 * somebody within the hour.
 */
export async function openMaintenance(
  p: Principal,
  input: {
    vehicleId: number;
    kind?: string;
    reason?: string;
    dueAt?: Date | null;
    dueOdometerKm?: number | null;
    /** False schedules it for later and leaves the vehicle rentable. */
    startNow?: boolean;
  },
): Promise<number | null> {
  if (!canWrite(p)) return null;
  const vehicle = await getVehicle(p, input.vehicleId);
  if (!vehicle) return null;

  const startNow = input.startNow ?? true;
  if (startNow && (vehicle.status === 'rented' || vehicle.status === 'reserved')) {
    // A promised machine cannot be taken off the road without telling the
    // person it was promised to; the rental has to be dealt with first.
    return null;
  }

  return db.transaction(async (tx) => {
    const [row] = await tx
      .insert(maintenanceJobs)
      .values({
        tenantId: p.tenantId,
        vehicleId: input.vehicleId,
        kind: input.kind ?? 'service',
        reason: input.reason ?? '',
        dueAt: input.dueAt ?? null,
        dueOdometerKm: input.dueOdometerKm ?? null,
        openedAt: startNow ? new Date() : null,
        openedBy: startNow ? p.userId : null,
      })
      .returning({ id: maintenanceJobs.id });

    if (startNow) {
      await setStatus(p.tenantId, input.vehicleId, 'maintenance', tx);
    }
    return row?.id ?? null;
  });
}

/** Close a job and put the machine back, unless another job still holds it. */
export async function closeMaintenance(
  p: Principal,
  id: number,
  input: { costCents?: number; note?: string } = {},
): Promise<boolean> {
  if (!canWrite(p)) return false;

  return db.transaction(async (tx) => {
    const [job] = await tx
      .select({ id: maintenanceJobs.id, vehicleId: maintenanceJobs.vehicleId })
      .from(maintenanceJobs)
      .where(
        and(eq(maintenanceJobs.id, id), eq(maintenanceJobs.tenantId, p.tenantId)),
      );
    if (!job) return false;

    await tx
      .update(maintenanceJobs)
      .set({
        closedAt: new Date(),
        closedBy: p.userId,
        ...(input.costCents !== undefined ? { costCents: input.costCents } : {}),
        ...(input.note !== undefined ? { note: input.note } : {}),
      })
      .where(eq(maintenanceJobs.id, id));

    const [{ remaining }] = await tx
      .select({ remaining: count() })
      .from(maintenanceJobs)
      .where(
        and(
          eq(maintenanceJobs.vehicleId, job.vehicleId),
          isNull(maintenanceJobs.closedAt),
          sql`${maintenanceJobs.openedAt} is not null`,
        ),
      );

    if (Number(remaining) === 0) {
      await setStatus(p.tenantId, job.vehicleId, 'available', tx);
    }
    return true;
  });
}
