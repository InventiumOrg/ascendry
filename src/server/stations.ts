/**
 * Stations and the delivery zones around them.
 *
 * Every function takes a `Principal` and filters by its tenant. The scope
 * helpers decide the rest: an admin reads every station in the business, a
 * station admin or counter member reads the ones they are assigned, and a
 * partner reads the ones their partner records link to.
 */

import { and, asc, eq, inArray, sql } from 'drizzle-orm';

import { db } from '@/db';
import { stationZones, stations, vehicles } from '@/db/schema';
import { exactPlace, distanceM, placeOf, type Place } from '@/lib/places';
import { canWrite, stationScope, type Principal } from '@/lib/roles';

export type Station = {
  id: number;
  name: string;
  address: string;
  ward: string;
  district: string;
  city: string;
  country: string;
  latitude: number | null;
  longitude: number | null;
  capacity: number;
  opensAt: string;
  closesAt: string;
  phone: string;
  /** How many vehicles call this station home, whatever their status. */
  fleetSize: number;
};

export type Zone = {
  id: number;
  stationId: number;
  name: string;
  radiusM: number | null;
  wards: string[];
  feeCents: number;
};

/** The tenant filter plus the caller's station scope, as one condition. */
function scoped(p: Principal) {
  const allowed = stationScope(p);
  const base = eq(stations.tenantId, p.tenantId);
  if (allowed === null) return base;
  if (allowed.length === 0) return and(base, sql`false`);
  return and(base, inArray(stations.id, allowed));
}

export async function listStations(p: Principal): Promise<Station[]> {
  const rows = await db
    .select({
      id: stations.id,
      name: stations.name,
      address: stations.address,
      ward: stations.ward,
      district: stations.district,
      city: stations.city,
      country: stations.country,
      latitude: stations.latitude,
      longitude: stations.longitude,
      capacity: stations.capacity,
      opensAt: stations.opensAt,
      closesAt: stations.closesAt,
      phone: stations.phone,
      fleetSize: sql<number>`(
        select count(*) from ${vehicles}
        where ${vehicles.homeStationId} = ${stations.id}
          and ${vehicles.status} <> 'retired'
      )`.mapWith(Number),
    })
    .from(stations)
    .where(scoped(p))
    .orderBy(asc(stations.name));

  return rows;
}

export async function getStation(p: Principal, id: number): Promise<Station | null> {
  const rows = await listStations(p);
  return rows.find((s) => s.id === id) ?? null;
}

export type StationInput = {
  name: string;
  address?: string;
  ward?: string;
  district?: string;
  city?: string;
  country?: string;
  latitude?: number | null;
  longitude?: number | null;
  capacity?: number;
  opensAt?: string;
  closesAt?: string;
  phone?: string;
};

export async function createStation(
  p: Principal,
  input: StationInput,
): Promise<number | null> {
  if (!canWrite(p)) return null;
  const [row] = await db
    .insert(stations)
    .values({
      tenantId: p.tenantId,
      name: input.name.trim(),
      address: input.address ?? '',
      ward: input.ward ?? '',
      district: input.district ?? '',
      city: input.city ?? '',
      country: input.country ?? 'Vietnam',
      latitude: input.latitude ?? null,
      longitude: input.longitude ?? null,
      capacity: input.capacity ?? 0,
      opensAt: input.opensAt ?? '07:00',
      closesAt: input.closesAt ?? '19:00',
      phone: input.phone ?? '',
    })
    .returning({ id: stations.id });
  return row?.id ?? null;
}

export async function updateStation(
  p: Principal,
  id: number,
  input: Partial<StationInput>,
): Promise<boolean> {
  if (!canWrite(p)) return false;
  // The scope check is a read against the caller's own scope, so a station in
  // another tenant — or one this admin does not work — cannot be edited by id.
  const existing = await getStation(p, id);
  if (!existing) return false;

  const updated = await db
    .update(stations)
    .set({
      ...(input.name !== undefined ? { name: input.name.trim() } : {}),
      ...(input.address !== undefined ? { address: input.address } : {}),
      ...(input.ward !== undefined ? { ward: input.ward } : {}),
      ...(input.district !== undefined ? { district: input.district } : {}),
      ...(input.city !== undefined ? { city: input.city } : {}),
      ...(input.country !== undefined ? { country: input.country } : {}),
      ...(input.latitude !== undefined ? { latitude: input.latitude } : {}),
      ...(input.longitude !== undefined ? { longitude: input.longitude } : {}),
      ...(input.capacity !== undefined ? { capacity: input.capacity } : {}),
      ...(input.opensAt !== undefined ? { opensAt: input.opensAt } : {}),
      ...(input.closesAt !== undefined ? { closesAt: input.closesAt } : {}),
      ...(input.phone !== undefined ? { phone: input.phone } : {}),
    })
    .where(and(eq(stations.id, id), eq(stations.tenantId, p.tenantId)))
    .returning({ id: stations.id });

  return updated.length > 0;
}

/* --------------------------------- zones --------------------------------- */

export async function listZones(p: Principal, stationId?: number): Promise<Zone[]> {
  const allowed = stationScope(p);
  const conditions = [eq(stationZones.tenantId, p.tenantId)];
  if (stationId !== undefined) conditions.push(eq(stationZones.stationId, stationId));
  if (allowed !== null) {
    if (allowed.length === 0) return [];
    conditions.push(inArray(stationZones.stationId, allowed));
  }

  const rows = await db
    .select({
      id: stationZones.id,
      stationId: stationZones.stationId,
      name: stationZones.name,
      radiusM: stationZones.radiusM,
      wards: stationZones.wards,
      feeCents: stationZones.feeCents,
    })
    .from(stationZones)
    .where(and(...conditions))
    // Nulls last: a radius zone is tried before a named-ward zone, so the
    // tightest circle wins and the ward list is the fallback it was meant as.
    .orderBy(sql`${stationZones.radiusM} asc nulls last`, asc(stationZones.feeCents));

  return rows.map((r) => ({ ...r, wards: r.wards ?? [] }));
}

export async function createZone(
  p: Principal,
  input: { stationId: number; name: string; radiusM?: number | null; wards?: string[]; feeCents: number },
): Promise<number | null> {
  if (!canWrite(p)) return null;
  const station = await getStation(p, input.stationId);
  if (!station) return null;

  const [row] = await db
    .insert(stationZones)
    .values({
      tenantId: p.tenantId,
      stationId: input.stationId,
      name: input.name.trim(),
      radiusM: input.radiusM ?? null,
      wards: input.wards && input.wards.length > 0 ? input.wards : null,
      feeCents: input.feeCents,
    })
    .returning({ id: stationZones.id });
  return row?.id ?? null;
}

export async function deleteZone(p: Principal, id: number): Promise<boolean> {
  if (!canWrite(p)) return false;
  const deleted = await db
    .delete(stationZones)
    .where(and(eq(stationZones.id, id), eq(stationZones.tenantId, p.tenantId)))
    .returning({ id: stationZones.id });
  return deleted.length > 0;
}

/* ------------------------------ zone matching ----------------------------- */

export type ZoneMatch =
  | { kind: 'zone'; zone: Zone; distanceM: number | null }
  /** Inside no zone: the station will not deliver there, or a human must price it. */
  | { kind: 'out-of-range'; nearestFeeCents: number | null; distanceM: number | null }
  /** The address could not be placed, so no circle can be tested against it. */
  | { kind: 'unplaceable' };

/**
 * Which zone an address falls in, and what that costs.
 *
 * Radius zones are tried in order, smallest first, so the free circle around
 * the station wins before the priced ring outside it. A ward-named zone is only
 * consulted when no circle matched, because a named ward is a coarser statement
 * than a measured distance.
 *
 * Returns `out-of-range` rather than the largest fee when nothing matches: a
 * delivery the station does not cover is a conversation, not a surcharge
 * applied silently.
 */
export async function zoneFor(
  p: Principal,
  stationId: number,
  address: { ward?: string | null; district?: string | null; city?: string | null; latitude?: number | null; longitude?: number | null },
): Promise<ZoneMatch> {
  const station = await getStation(p, stationId);
  if (!station) return { kind: 'unplaceable' };

  const zones = await listZones(p, stationId);
  if (zones.length === 0) return { kind: 'out-of-range', nearestFeeCents: null, distanceM: null };

  const stationPlace: Place | null =
    exactPlace(station.latitude, station.longitude) ?? placeOf(station);
  const addressPlace: Place | null =
    exactPlace(address.latitude, address.longitude) ?? placeOf(address);

  let metres: number | null = null;
  if (stationPlace && addressPlace) {
    metres = Math.round(distanceM(stationPlace.at, addressPlace.at));
  }

  if (metres !== null) {
    for (const zone of zones) {
      if (zone.radiusM != null && metres <= zone.radiusM) {
        return { kind: 'zone', zone, distanceM: metres };
      }
    }
  }

  const ward = (address.ward ?? '').trim().toLowerCase();
  if (ward) {
    for (const zone of zones) {
      if (zone.wards.some((w) => w.trim().toLowerCase() === ward)) {
        return { kind: 'zone', zone, distanceM: metres };
      }
    }
  }

  if (metres === null && !ward) return { kind: 'unplaceable' };

  const fees = zones.map((z) => z.feeCents);
  return {
    kind: 'out-of-range',
    nearestFeeCents: fees.length > 0 ? Math.max(...fees) : null,
    distanceM: metres,
  };
}
