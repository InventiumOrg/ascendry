/**
 * The position ledger — the only way a vehicle's location is written or read.
 *
 * There is no current-position column anywhere in the schema. "Where is it" is
 * the latest row; "where was it on Tuesday" is a range of rows. A magnet tag
 * reporting for real appends rows with `source = 'magnet_tag'` through the same
 * function the seeder uses, and nothing downstream changes.
 *
 * `source` is carried to every surface that draws a pin, with the age of the
 * reading, because a seeded point, a tag's reading and a staff member's note
 * are three different kinds of claim.
 */

import { and, asc, desc, eq, gte, inArray, sql } from 'drizzle-orm';

import { db } from '@/db';
import { vehiclePositions, vehicles } from '@/db/schema';
import { stationScope, type Principal } from '@/lib/roles';
import { pct } from './shared';

export type PositionSource = 'seed' | 'magnet_tag' | 'staff' | 'station';

export type Position = {
  id: number;
  vehicleId: number;
  latitude: number;
  longitude: number;
  source: PositionSource;
  accuracyM: number | null;
  batteryPct: number | null;
  rentalId: number | null;
  recordedAt: Date;
};

export type PositionInput = {
  vehicleId: number;
  latitude: number;
  longitude: number;
  source: PositionSource;
  accuracyM?: number | null;
  batteryPct?: number | null;
  rentalId?: number | null;
  recordedAt?: Date;
};

/**
 * Append a reading.
 *
 * Coordinates are validated here and not at the edge, because this is the only
 * door: a reading from the ingest endpoint, the seeder and a staff form all
 * arrive through it, and a check at one caller is a check two callers skip.
 * Takes an optional transaction so a hand-out or a return can record where the
 * machine went in the same transaction as the event.
 */
export async function record(
  tenantId: number,
  input: PositionInput,
  tx: Pick<typeof db, 'insert'> = db,
): Promise<number | null> {
  const { latitude, longitude } = input;
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  if (latitude < -90 || latitude > 90) return null;
  if (longitude < -180 || longitude > 180) return null;

  const [row] = await tx
    .insert(vehiclePositions)
    .values({
      tenantId,
      vehicleId: input.vehicleId,
      latitude,
      longitude,
      source: input.source,
      accuracyM: input.accuracyM ?? null,
      batteryPct: pct(input.batteryPct),
      rentalId: input.rentalId ?? null,
      recordedAt: input.recordedAt ?? new Date(),
    })
    .returning({ id: vehiclePositions.id });

  return row?.id ?? null;
}

/**
 * The latest reading for each of several vehicles, in one query.
 *
 * `distinct on (vehicle_id)` with a matching index: Postgres walks the index
 * backwards and stops at the first row per vehicle, which is what the fleet map
 * needs and what a `group by` with a self-join would not give cheaply.
 */
export async function latestFor(
  tenantId: number,
  vehicleIds: number[],
): Promise<Map<number, Position>> {
  if (vehicleIds.length === 0) return new Map();

  const rows = await db
    .selectDistinctOn([vehiclePositions.vehicleId], {
      id: vehiclePositions.id,
      vehicleId: vehiclePositions.vehicleId,
      latitude: vehiclePositions.latitude,
      longitude: vehiclePositions.longitude,
      source: vehiclePositions.source,
      accuracyM: vehiclePositions.accuracyM,
      batteryPct: vehiclePositions.batteryPct,
      rentalId: vehiclePositions.rentalId,
      recordedAt: vehiclePositions.recordedAt,
    })
    .from(vehiclePositions)
    .where(
      and(
        eq(vehiclePositions.tenantId, tenantId),
        inArray(vehiclePositions.vehicleId, vehicleIds),
      ),
    )
    .orderBy(asc(vehiclePositions.vehicleId), desc(vehiclePositions.recordedAt));

  return new Map(rows.map((r) => [r.vehicleId, r as Position]));
}

/**
 * One vehicle's trail, newest first.
 *
 * Scoped through the vehicle's home station, so a counter member cannot read
 * the movements of a machine at the branch across town by guessing its id.
 */
export async function trailFor(
  p: Principal,
  vehicleId: number,
  options: { since?: Date; limit?: number } = {},
): Promise<Position[]> {
  const allowed = stationScope(p);
  const vehicleConditions = [
    eq(vehicles.id, vehicleId),
    eq(vehicles.tenantId, p.tenantId),
  ];
  if (allowed !== null) {
    if (allowed.length === 0) return [];
    vehicleConditions.push(inArray(vehicles.homeStationId, allowed));
  }

  const [owned] = await db
    .select({ id: vehicles.id })
    .from(vehicles)
    .where(and(...vehicleConditions));
  if (!owned) return [];

  const conditions = [
    eq(vehiclePositions.tenantId, p.tenantId),
    eq(vehiclePositions.vehicleId, vehicleId),
  ];
  if (options.since) conditions.push(gte(vehiclePositions.recordedAt, options.since));

  return db
    .select({
      id: vehiclePositions.id,
      vehicleId: vehiclePositions.vehicleId,
      latitude: vehiclePositions.latitude,
      longitude: vehiclePositions.longitude,
      source: vehiclePositions.source,
      accuracyM: vehiclePositions.accuracyM,
      batteryPct: vehiclePositions.batteryPct,
      rentalId: vehiclePositions.rentalId,
      recordedAt: vehiclePositions.recordedAt,
    })
    .from(vehiclePositions)
    .where(and(...conditions))
    .orderBy(desc(vehiclePositions.recordedAt))
    .limit(options.limit ?? 200) as Promise<Position[]>;
}

/** How a source reads on screen. A reader is told which kind of claim this is. */
export const SOURCE_WORD: Record<PositionSource, string> = {
  seed: 'simulated',
  magnet_tag: 'tag',
  staff: 'staff-entered',
  station: 'at station',
};

/**
 * One line a surface can print beside a pin: how old, and how it was obtained.
 *
 * Not a formatter for its own sake. Every map in this product has to say this,
 * and leaving it to each caller is how one of them ends up not saying it.
 */
export function provenance(position: Position | null, now: Date = new Date()): string {
  if (!position) return 'never reported';
  return describeReading(position.source, position.recordedAt, now);
}

/**
 * The same line, from the two fields that actually carry it.
 *
 * `listVehicles` folds the latest reading onto each row rather than returning a
 * whole `Position`, so a caller holding a vehicle has the source and the time
 * but no position object. Without this it would have to build a fake one to get
 * a sentence — and a fake row with a zeroed latitude is exactly the kind of
 * thing that later gets drawn on a map.
 */
export function describeReading(
  source: string | null,
  recordedAt: Date | null,
  now: Date = new Date(),
): string {
  if (!recordedAt) return 'never reported';
  const minutes = Math.round((now.getTime() - recordedAt.getTime()) / 60_000);
  const age =
    minutes < 1
      ? 'just now'
      : minutes < 60
        ? `${minutes} min ago`
        : minutes < 60 * 24
          ? `${Math.round(minutes / 60)} h ago`
          : `${Math.round(minutes / (60 * 24))} d ago`;
  const word = source
    ? ((SOURCE_WORD as Record<string, string>)[source] ?? source)
    : 'unknown source';
  return `${word} · ${age}`;
}

/**
 * The tenant and vehicle behind a magnet tag, or null.
 *
 * The ingest endpoint has no session: a tag is a device, not a person. This is
 * the whole of its authorisation — an unknown tag writes nothing — and the
 * tenant comes from the vehicle rather than from the request, so a tag cannot
 * claim to belong to a business it does not.
 */
export async function vehicleForTag(
  tagId: string,
): Promise<{ vehicleId: number; tenantId: number } | null> {
  const [row] = await db
    .select({ vehicleId: vehicles.id, tenantId: vehicles.tenantId })
    .from(vehicles)
    .where(eq(vehicles.tagId, tagId));
  return row ?? null;
}

/** Readings recorded per source, for the honesty line on the fleet map. */
export async function sourceMix(
  p: Principal,
  since: Date,
): Promise<{ source: string; readings: number }[]> {
  return db
    .select({
      source: vehiclePositions.source,
      readings: sql<number>`count(*)`.mapWith(Number),
    })
    .from(vehiclePositions)
    .where(
      and(
        eq(vehiclePositions.tenantId, p.tenantId),
        gte(vehiclePositions.recordedAt, since),
      ),
    )
    .groupBy(vehiclePositions.source);
}
