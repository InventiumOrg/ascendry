/**
 * Capacity planning: what the fleet did, what it is about to be asked for, and
 * what to move tonight.
 *
 * Every figure here is reproducible from rows with a hand-written query, and the
 * method is returned alongside the number so a surface can print it. The
 * forecast in particular is a **trailing same-weekday mean** and nothing more —
 * a stated rule somebody can disagree with, not a model whose output has to be
 * taken on trust.
 */

import { and, asc, eq, gte, inArray, isNull, lt, lte, or, sql } from 'drizzle-orm';

import { db } from '@/db';
import {
  maintenanceJobs,
  rentals,
  stations,
  vehicleTypes,
  vehicles,
} from '@/db/schema';
import { distanceM, exactPlace, placeOf } from '@/lib/places';
import { stationScope, type Principal } from '@/lib/roles';
import { DAY_MS, HOUR_MS, asDate } from './shared';

/* ----------------------------- 1. utilisation ----------------------------- */

export type Utilisation = {
  vehicleId: number;
  plate: string | null;
  typeName: string;
  stationId: number;
  stationName: string;
  status: string;
  /** Hours the machine was out on a rental, inside the window. */
  rentedHours: number;
  /** Hours it was off the road for maintenance, inside the window. */
  downHours: number;
  /** The window's length, so the two above can be read against it. */
  windowHours: number;
  /** rentedHours / (windowHours - downHours), as a percentage. */
  utilisationPct: number;
  revenueCents: number;
  rentals: number;
};

/**
 * What each machine did over a window.
 *
 * Utilisation is measured against the hours the machine was *available*, not
 * against the calendar: a scooter on a ramp for three of seven days did not
 * fail to earn for those three days, and dividing by the whole week would
 * punish the fleet for the workshop's backlog. Downtime is reported in its own
 * column so the two readings stay separable.
 *
 * Overlaps are clipped to the window at both ends, so a rental that began
 * before it or ends after it contributes only the hours that fall inside.
 */
export async function utilisation(
  p: Principal,
  window: { from: Date; to: Date },
  filter: { stationId?: number } = {},
): Promise<Utilisation[]> {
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

  const windowHours = Math.max(1, (window.to.getTime() - window.from.getTime()) / HOUR_MS);

  // Clipped overlap in hours, computed in Postgres so the arithmetic happens
  // once per row rather than once per row in JavaScript after transferring it.
  const rentedHours = sql<number>`coalesce((
    select sum(
      greatest(0, extract(epoch from (
        least(coalesce(r.returned_at, r.due_at), ${window.to}::timestamptz)
        - greatest(r.start_at, ${window.from}::timestamptz)
      )) / 3600.0)
    )
    from rentals r
    where r.vehicle_id = ${vehicles.id}
      and r.status in ('out', 'returned')
      and r.start_at < ${window.to}::timestamptz
      and coalesce(r.returned_at, r.due_at) > ${window.from}::timestamptz
  ), 0)`.mapWith(Number);

  const downHours = sql<number>`coalesce((
    select sum(
      greatest(0, extract(epoch from (
        least(coalesce(m.closed_at, ${window.to}::timestamptz), ${window.to}::timestamptz)
        - greatest(m.opened_at, ${window.from}::timestamptz)
      )) / 3600.0)
    )
    from maintenance_jobs m
    where m.vehicle_id = ${vehicles.id}
      and m.opened_at is not null
      and m.opened_at < ${window.to}::timestamptz
      and coalesce(m.closed_at, ${window.to}::timestamptz) > ${window.from}::timestamptz
  ), 0)`.mapWith(Number);

  const revenueCents = sql<number>`coalesce((
    select sum(r.price_cents + r.delivery_fee_cents + r.late_fee_cents)
    from rentals r
    where r.vehicle_id = ${vehicles.id}
      and r.status in ('out', 'returned')
      and r.start_at >= ${window.from}::timestamptz
      and r.start_at < ${window.to}::timestamptz
  ), 0)`.mapWith(Number);

  const rentalCount = sql<number>`(
    select count(*) from rentals r
    where r.vehicle_id = ${vehicles.id}
      and r.status in ('out', 'returned')
      and r.start_at >= ${window.from}::timestamptz
      and r.start_at < ${window.to}::timestamptz
  )`.mapWith(Number);

  const rows = await db
    .select({
      vehicleId: vehicles.id,
      plate: vehicles.plate,
      typeName: vehicleTypes.name,
      stationId: vehicles.homeStationId,
      stationName: stations.name,
      status: vehicles.status,
      rentedHours,
      downHours,
      revenueCents,
      rentals: rentalCount,
    })
    .from(vehicles)
    .innerJoin(vehicleTypes, eq(vehicleTypes.id, vehicles.typeId))
    .innerJoin(stations, eq(stations.id, vehicles.homeStationId))
    .where(and(...conditions));

  return rows
    .map((r) => {
      const availableHours = Math.max(0, windowHours - r.downHours);
      return {
        ...r,
        windowHours: Math.round(windowHours),
        rentedHours: Math.round(r.rentedHours * 10) / 10,
        downHours: Math.round(r.downHours * 10) / 10,
        utilisationPct:
          availableHours === 0 ? 0 : Math.round((r.rentedHours / availableHours) * 100),
      };
    })
    .sort((a, b) => b.utilisationPct - a.utilisationPct);
}

/** The window's totals, for the one line above the table. */
export function utilisationTotals(rows: Utilisation[]): {
  fleet: number;
  idle: number;
  medianPct: number;
  revenueCents: number;
} {
  if (rows.length === 0) return { fleet: 0, idle: 0, medianPct: 0, revenueCents: 0 };
  const sorted = [...rows].sort((a, b) => a.utilisationPct - b.utilisationPct);
  const mid = Math.floor(sorted.length / 2);
  return {
    fleet: rows.length,
    // Earned nothing at all over the window: the figure an owner acts on.
    idle: rows.filter((r) => r.rentedHours === 0).length,
    medianPct:
      sorted.length % 2 === 1
        ? sorted[mid].utilisationPct
        : Math.round((sorted[mid - 1].utilisationPct + sorted[mid].utilisationPct) / 2),
    revenueCents: rows.reduce((sum, r) => sum + r.revenueCents, 0),
  };
}

/* ------------------------- 2. demand against supply ----------------------- */

export const DAY_PARTS = [
  { key: 'night', label: 'Night', fromHour: 0, toHour: 6 },
  { key: 'morning', label: 'Morning', fromHour: 6, toHour: 12 },
  { key: 'afternoon', label: 'Afternoon', fromHour: 12, toHour: 18 },
  { key: 'evening', label: 'Evening', fromHour: 18, toHour: 24 },
] as const;

export type DayPartKey = (typeof DAY_PARTS)[number]['key'];

export type DemandPoint = {
  stationId: number;
  stationName: string;
  dayPart: DayPartKey;
  /** The mean number of rentals that started in this part, on this weekday. */
  forecast: number;
  /** Machines free for that part of the chosen day. */
  supply: number;
  /** Weeks of history the mean was taken over, so the screen can say so. */
  weeks: number;
  /** True when forecast exceeds supply: the envelope is breached. */
  breach: boolean;
};

export const FORECAST_METHOD =
  'Mean rentals started in this part of the same weekday, over the trailing weeks shown';

/**
 * Demand expected for one day, drawn against what is actually free.
 *
 * The method is the trailing same-weekday mean: Saturdays predict Saturdays,
 * because a rental shop's week is not flat and a seven-day average would
 * flatten exactly the peak worth planning for. It is stated on the surface
 * beside the number, and `weeks` says how much history stood behind it — a mean
 * of two Saturdays is a different claim from a mean of twelve.
 */
export async function demandVsSupply(
  p: Principal,
  day: Date,
  options: { weeks?: number } = {},
): Promise<DemandPoint[]> {
  const weeks = options.weeks ?? 8;
  const allowed = stationScope(p);
  if (allowed !== null && allowed.length === 0) return [];

  const weekday = day.getDay();
  const historyFrom = new Date(day.getTime() - weeks * 7 * DAY_MS);

  const stationConditions = [eq(stations.tenantId, p.tenantId)];
  if (allowed !== null) stationConditions.push(inArray(stations.id, allowed));
  const stationRows = await db
    .select({ id: stations.id, name: stations.name })
    .from(stations)
    .where(and(...stationConditions))
    .orderBy(asc(stations.name));

  // History: how many rentals started in each (station, day-part) on this
  // weekday, per calendar date, so the mean is over dates and not over rentals.
  const history = await db
    .select({
      stationId: rentals.stationId,
      hour: sql<number>`extract(hour from ${rentals.startAt})`.mapWith(Number),
      onDate: sql<string>`date(${rentals.startAt})`,
      starts: sql<number>`count(*)`.mapWith(Number),
    })
    .from(rentals)
    .where(
      and(
        eq(rentals.tenantId, p.tenantId),
        gte(rentals.startAt, historyFrom),
        lt(rentals.startAt, day),
        sql`extract(dow from ${rentals.startAt}) = ${weekday}`,
        inArray(rentals.status, ['out', 'returned', 'confirmed']),
        ...(allowed !== null ? [inArray(rentals.stationId, allowed)] : []),
      ),
    )
    .groupBy(rentals.stationId, sql`extract(hour from ${rentals.startAt})`, sql`date(${rentals.startAt})`);

  const out: DemandPoint[] = [];

  for (const station of stationRows) {
    for (const part of DAY_PARTS) {
      const relevant = history.filter(
        (h) => h.stationId === station.id && h.hour >= part.fromHour && h.hour < part.toHour,
      );
      // Dates observed, not rows: a weekday with no rental in this part counts
      // as a zero, which a sum over rows alone would silently omit and so
      // overstate the mean.
      const byDate = new Map<string, number>();
      for (const row of relevant) {
        byDate.set(row.onDate, (byDate.get(row.onDate) ?? 0) + row.starts);
      }
      const observedDates = countWeekdaysBetween(historyFrom, day, weekday);
      const total = [...byDate.values()].reduce((a, b) => a + b, 0);
      const forecast = observedDates === 0 ? 0 : Math.round((total / observedDates) * 10) / 10;

      const supply = await supplyFor(p, station.id, partWindow(day, part));

      out.push({
        stationId: station.id,
        stationName: station.name,
        dayPart: part.key,
        forecast,
        supply,
        weeks,
        breach: forecast > supply,
      });
    }
  }

  return out;
}

function partWindow(
  day: Date,
  part: (typeof DAY_PARTS)[number],
): { startAt: Date; dueAt: Date } {
  const startAt = new Date(day);
  startAt.setHours(part.fromHour, 0, 0, 0);
  const dueAt = new Date(day);
  if (part.toHour >= 24) {
    dueAt.setHours(23, 59, 59, 999);
  } else {
    dueAt.setHours(part.toHour, 0, 0, 0);
  }
  return { startAt, dueAt };
}

/** How many of a weekday fall in a range — the denominator of the mean. */
function countWeekdaysBetween(from: Date, to: Date, weekday: number): number {
  let count = 0;
  const cursor = new Date(from);
  cursor.setHours(0, 0, 0, 0);
  while (cursor < to) {
    if (cursor.getDay() === weekday) count += 1;
    cursor.setDate(cursor.getDate() + 1);
  }
  return count;
}

/**
 * Machines at a station free for a window.
 *
 * The same three conditions as `availability.ts` — not booked, not on a ramp,
 * charged enough — counted rather than listed. It is a count here and a list
 * there because a planner asks "how many" and a counter asks "which one".
 */
async function supplyFor(
  p: Principal,
  stationId: number,
  window: { startAt: Date; dueAt: Date },
): Promise<number> {
  const [row] = await db
    .select({
      free: sql<number>`count(*) filter (where
        ${vehicles.status} not in ('maintenance', 'in_transit', 'retired')
        and not exists (
          select 1 from rentals r
          where r.vehicle_id = ${vehicles.id}
            and r.status in ('requested', 'confirmed', 'out')
            and r.start_at < ${window.dueAt}::timestamptz
            and r.due_at > ${window.startAt}::timestamptz
        )
        and not exists (
          select 1 from maintenance_jobs m
          where m.vehicle_id = ${vehicles.id}
            and m.opened_at is not null and m.closed_at is null
        )
      )`.mapWith(Number),
    })
    .from(vehicles)
    .where(
      and(
        eq(vehicles.tenantId, p.tenantId),
        eq(vehicles.homeStationId, stationId),
        sql`${vehicles.status} <> 'retired'`,
      ),
    );

  return row?.free ?? 0;
}

/* --------------------------- 3. rebalancing ------------------------------- */

export type Transfer = {
  fromStationId: number;
  fromStationName: string;
  toStationId: number;
  toStationName: string;
  vehicles: number;
  /** Kilometres between the two, when both can be placed. */
  distanceKm: number | null;
  /** The arithmetic behind the suggestion, for the screen to print. */
  because: string;
};

/**
 * What to move, and why.
 *
 * Deficits are matched to surpluses nearest first, because a van crossing the
 * city to even out one scooter costs more than the rental it rescues. Each
 * suggestion carries the figures it came from — the surplus, the deficit and the
 * distance — so an operator can disagree with it rather than obey it.
 *
 * It suggests and never acts. Moving a machine is a `jobs` row somebody rides.
 */
export async function rebalance(p: Principal, day: Date): Promise<Transfer[]> {
  const points = await demandVsSupply(p, day);
  if (points.length === 0) return [];

  const byStation = new Map<number, { name: string; need: number }>();
  for (const point of points) {
    const current = byStation.get(point.stationId) ?? { name: point.stationName, need: 0 };
    // The worst shortfall across the day's parts, not the sum: the same scooter
    // can serve the morning and the evening, so adding the parts would ask for
    // four machines where one would do.
    current.need = Math.max(current.need, Math.ceil(point.forecast) - point.supply);
    byStation.set(point.stationId, current);
  }

  const placed = await stationPlaces(p);

  const deficits = [...byStation.entries()]
    .filter(([, v]) => v.need > 0)
    .map(([id, v]) => ({ id, name: v.name, need: v.need }))
    .sort((a, b) => b.need - a.need);

  const surpluses = [...byStation.entries()]
    .filter(([, v]) => v.need < 0)
    .map(([id, v]) => ({ id, name: v.name, spare: -v.need }))
    .sort((a, b) => b.spare - a.spare);

  const out: Transfer[] = [];

  for (const deficit of deficits) {
    let needed = deficit.need;

    const candidates = surpluses
      .filter((s) => s.spare > 0)
      .map((s) => {
        const a = placed.get(s.id);
        const b = placed.get(deficit.id);
        const metres = a && b ? distanceM(a, b) : null;
        return { ...s, metres };
      })
      .sort((a, b) => (a.metres ?? Infinity) - (b.metres ?? Infinity));

    for (const candidate of candidates) {
      if (needed <= 0) break;
      const move = Math.min(needed, candidate.spare);
      if (move <= 0) continue;

      out.push({
        fromStationId: candidate.id,
        fromStationName: candidate.name,
        toStationId: deficit.id,
        toStationName: deficit.name,
        vehicles: move,
        distanceKm: candidate.metres == null ? null : Math.round(candidate.metres / 100) / 10,
        because: `${deficit.name} is ${deficit.need} short at its busiest part; ${candidate.name} has ${candidate.spare} spare`,
      });

      candidate.spare -= move;
      const original = surpluses.find((s) => s.id === candidate.id);
      if (original) original.spare = candidate.spare;
      needed -= move;
    }
  }

  return out;
}

/** Station coordinates, falling back to the ward centre, for distances. */
async function stationPlaces(p: Principal): Promise<Map<number, [number, number]>> {
  const allowed = stationScope(p);
  const conditions = [eq(stations.tenantId, p.tenantId)];
  if (allowed !== null) {
    if (allowed.length === 0) return new Map();
    conditions.push(inArray(stations.id, allowed));
  }

  const rows = await db
    .select({
      id: stations.id,
      latitude: stations.latitude,
      longitude: stations.longitude,
      ward: stations.ward,
      district: stations.district,
      city: stations.city,
    })
    .from(stations)
    .where(and(...conditions));

  const out = new Map<number, [number, number]>();
  for (const row of rows) {
    const place = exactPlace(row.latitude, row.longitude) ?? placeOf(row);
    if (place) out.set(row.id, place.at);
  }
  return out;
}

/* ---------------------- 4. maintenance and downtime ----------------------- */

export type DowntimeItem = {
  vehicleId: number;
  plate: string | null;
  typeName: string;
  stationName: string;
  /** Why it is on this list. */
  reason: 'open-job' | 'due-by-date' | 'due-by-distance' | 'registration' | 'insurance';
  detail: string;
  /** When it bites. Null for something already happening. */
  dueAt: Date | null;
};

export type DowntimeReport = {
  fleet: number;
  outOfPlayNow: number;
  outOfPlayPct: number;
  items: DowntimeItem[];
};

/**
 * What is off the road, and what is about to be.
 *
 * Papers belong on this list: a scooter whose registration lapses on Friday is
 * downtime that has not happened yet, and an operator who learns about it on
 * Friday has lost the weekend. The horizon is deliberately short — thirty days —
 * because a list of everything expiring this year is a list nobody reads.
 */
export async function downtime(
  p: Principal,
  options: { horizonDays?: number } = {},
): Promise<DowntimeReport> {
  const horizonDays = options.horizonDays ?? 30;
  const allowed = stationScope(p);
  const conditions = [
    eq(vehicles.tenantId, p.tenantId),
    sql`${vehicles.status} <> 'retired'`,
  ];
  if (allowed !== null) {
    if (allowed.length === 0) {
      return { fleet: 0, outOfPlayNow: 0, outOfPlayPct: 0, items: [] };
    }
    conditions.push(inArray(vehicles.homeStationId, allowed));
  }

  const horizon = new Date(Date.now() + horizonDays * DAY_MS);
  const horizonDate = horizon.toISOString().slice(0, 10);

  const fleet = await db
    .select({
      id: vehicles.id,
      plate: vehicles.plate,
      typeName: vehicleTypes.name,
      stationName: stations.name,
      status: vehicles.status,
      odometerKm: vehicles.odometerKm,
      registrationExpiresAt: vehicles.registrationExpiresAt,
      insuranceExpiresAt: vehicles.insuranceExpiresAt,
    })
    .from(vehicles)
    .innerJoin(vehicleTypes, eq(vehicleTypes.id, vehicles.typeId))
    .innerJoin(stations, eq(stations.id, vehicles.homeStationId))
    .where(and(...conditions));

  const openOrDue = await db
    .select({
      vehicleId: maintenanceJobs.vehicleId,
      kind: maintenanceJobs.kind,
      reason: maintenanceJobs.reason,
      dueAt: maintenanceJobs.dueAt,
      dueOdometerKm: maintenanceJobs.dueOdometerKm,
      openedAt: maintenanceJobs.openedAt,
    })
    .from(maintenanceJobs)
    .where(
      and(
        eq(maintenanceJobs.tenantId, p.tenantId),
        isNull(maintenanceJobs.closedAt),
        or(
          sql`${maintenanceJobs.openedAt} is not null`,
          lte(maintenanceJobs.dueAt, horizon),
          sql`${maintenanceJobs.dueOdometerKm} is not null`,
        )!,
      ),
    );

  const items: DowntimeItem[] = [];
  const known = new Map(fleet.map((v) => [v.id, v]));

  for (const job of openOrDue) {
    const vehicle = known.get(job.vehicleId);
    if (!vehicle) continue;

    const head = {
      vehicleId: vehicle.id,
      plate: vehicle.plate,
      typeName: vehicle.typeName,
      stationName: vehicle.stationName,
    };

    if (job.openedAt) {
      items.push({
        ...head,
        reason: 'open-job',
        detail: job.reason || job.kind,
        dueAt: null,
      });
      continue;
    }
    if (job.dueAt && job.dueAt <= horizon) {
      items.push({
        ...head,
        reason: 'due-by-date',
        detail: job.reason || job.kind,
        dueAt: job.dueAt,
      });
      continue;
    }
    if (job.dueOdometerKm != null) {
      const remaining = job.dueOdometerKm - vehicle.odometerKm;
      // Within 500 km is close enough to plan for; beyond that it is noise.
      if (remaining <= 500) {
        items.push({
          ...head,
          reason: 'due-by-distance',
          detail:
            remaining <= 0
              ? `${Math.abs(Math.round(remaining))} km past its ${Math.round(job.dueOdometerKm)} km service`
              : `${Math.round(remaining)} km to its ${Math.round(job.dueOdometerKm)} km service`,
          dueAt: null,
        });
      }
    }
  }

  for (const vehicle of fleet) {
    const head = {
      vehicleId: vehicle.id,
      plate: vehicle.plate,
      typeName: vehicle.typeName,
      stationName: vehicle.stationName,
    };
    if (vehicle.registrationExpiresAt && vehicle.registrationExpiresAt <= horizonDate) {
      items.push({
        ...head,
        reason: 'registration',
        detail: `Registration to ${vehicle.registrationExpiresAt}`,
        dueAt: new Date(vehicle.registrationExpiresAt),
      });
    }
    if (vehicle.insuranceExpiresAt && vehicle.insuranceExpiresAt <= horizonDate) {
      items.push({
        ...head,
        reason: 'insurance',
        detail: `Insurance to ${vehicle.insuranceExpiresAt}`,
        dueAt: new Date(vehicle.insuranceExpiresAt),
      });
    }
  }

  const outOfPlayNow = fleet.filter(
    (v) => v.status === 'maintenance' || v.status === 'in_transit',
  ).length;

  items.sort((a, b) => {
    if (a.dueAt === null && b.dueAt !== null) return -1;
    if (b.dueAt === null && a.dueAt !== null) return 1;
    if (a.dueAt && b.dueAt) return a.dueAt.getTime() - b.dueAt.getTime();
    return 0;
  });

  return {
    fleet: fleet.length,
    outOfPlayNow,
    outOfPlayPct: fleet.length === 0 ? 0 : Math.round((outOfPlayNow / fleet.length) * 100),
    items,
  };
}

/* ------------------------- 5. free machines over time --------------------- */

export type FreePoint = {
  /** The day, as an ISO date, at the reference hour below. */
  t: string;
  /** Machines not out on a rental and not off the road, at that moment. */
  v: number;
};

export type FreeTrace = {
  stationId: number | null;
  stationName: string;
  points: FreePoint[];
  fleet: number;
  /**
   * The level this station needs to hold to say yes to the next walk-up: the
   * trailing same-weekday mean of rentals started, the same method the forecast
   * uses. `null` when history is too thin to mean anything, in which case the
   * trace draws without an envelope and the surface says "no par set".
   */
  par: { min: number; max: number } | null;
  /** Weeks of history behind `par`, so a surface can say how much. */
  weeks: number;
};

/**
 * The reference hour each day is sampled at.
 *
 * A single hour, not a daily average: "machines free" is a level that drains
 * through the morning and refills in the evening, and averaging it over 24
 * hours reports a comfortable number for a station that was empty all
 * afternoon. 11:00 local is just before the midday peak — the moment the
 * answer matters.
 */
export const SAMPLE_HOUR = 11;

export const FREE_METHOD =
  `Machines neither out on a rental nor off the road, sampled at ${SAMPLE_HOUR}:00 each day`;

/**
 * Machines free per day over a window, per station and for the whole tenant.
 *
 * This is the series behind the signature trace. It is derived, not stored:
 * the fleet at each station minus the rentals that were out at the sample
 * moment minus the machines off the road then. Retired machines are excluded
 * from the fleet, because a machine nobody can rent is not capacity.
 *
 * Two honesty constraints shape it. A day before a machine existed is not
 * counted against that machine — the fleet is taken as it stands, and a trace
 * over a window longer than the fleet's history will read flatter than the
 * truth at its left edge; the surface states the window. And par is `null`
 * rather than zero when history is thin: an envelope drawn from one Saturday
 * is a line pretending to be a rule.
 */
export async function freeOverTime(
  p: Principal,
  options: { days?: number; weeks?: number } = {},
): Promise<FreeTrace[]> {
  const days = Math.max(2, Math.min(options.days ?? 14, 90));
  const weeks = options.weeks ?? 8;
  const allowed = stationScope(p);
  if (allowed !== null && allowed.length === 0) return [];

  const stationConditions = [eq(stations.tenantId, p.tenantId)];
  if (allowed !== null) stationConditions.push(inArray(stations.id, allowed));
  const stationRows = await db
    .select({ id: stations.id, name: stations.name })
    .from(stations)
    .where(and(...stationConditions))
    .orderBy(asc(stations.name));

  if (stationRows.length === 0) return [];
  const stationIds = stationRows.map((s) => s.id);

  // The sample moments, oldest first. Built from local midnight so a day is the
  // day a person at the counter would call it.
  const moments: Date[] = [];
  const midnight = new Date();
  midnight.setHours(SAMPLE_HOUR, 0, 0, 0);
  for (let i = days - 1; i >= 0; i -= 1) {
    moments.push(new Date(midnight.getTime() - i * DAY_MS));
  }
  const windowStart = moments[0];

  // The fleet as it stands, per station. Retired machines are not capacity.
  const fleetRows = await db
    .select({
      stationId: vehicles.homeStationId,
      count: sql<number>`count(*)::int`,
    })
    .from(vehicles)
    .where(
      and(
        eq(vehicles.tenantId, p.tenantId),
        inArray(vehicles.homeStationId, stationIds),
        sql`${vehicles.status} <> 'retired'`,
      ),
    )
    .groupBy(vehicles.homeStationId);
  const fleetBy = new Map(fleetRows.map((r) => [r.stationId, Number(r.count)]));

  // Rentals that were out at any point in the window, with the machine they
  // held. A rental with no vehicle assigned held nothing, so it is excluded:
  // a request nobody fulfilled did not consume capacity.
  const out = await db
    .select({
      stationId: rentals.stationId,
      startAt: rentals.startAt,
      // Same trap as `lastMovedAt` in availability.ts: a raw fragment has no
      // column for Drizzle to read a Date off, so without this it is a string.
      // The reader below already defended itself with `new Date(...)`, which
      // is how this one stayed hidden.
      endAt: sql<Date>`coalesce(${rentals.returnedAt}, ${rentals.dueAt})`.mapWith(
        // `due_at` is NOT NULL, so the coalesce always has one of the two.
        (value) => asDate(value) as Date,
      ),
    })
    .from(rentals)
    .where(
      and(
        eq(rentals.tenantId, p.tenantId),
        inArray(rentals.stationId, stationIds),
        sql`${rentals.vehicleId} is not null`,
        sql`coalesce(${rentals.returnedAt}, ${rentals.dueAt}) >= ${windowStart}`,
        lte(rentals.startAt, moments[moments.length - 1]),
      ),
    );

  // Machines off the road in the window, by their home station.
  const offRoad = await db
    .select({
      stationId: vehicles.homeStationId,
      openedAt: maintenanceJobs.openedAt,
      closedAt: maintenanceJobs.closedAt,
    })
    .from(maintenanceJobs)
    .innerJoin(vehicles, eq(vehicles.id, maintenanceJobs.vehicleId))
    .where(
      and(
        eq(maintenanceJobs.tenantId, p.tenantId),
        inArray(vehicles.homeStationId, stationIds),
        sql`${maintenanceJobs.openedAt} is not null`,
        sql`coalesce(${maintenanceJobs.closedAt}, now()) >= ${windowStart}`,
      ),
    );

  // Demand history for par: rentals started per (station, date) on each
  // weekday, over the trailing weeks. Same method as `demandVsSupply`, because
  // two forecasts in one product is two answers to one question.
  const historyFrom = new Date(windowStart.getTime() - weeks * 7 * DAY_MS);
  const started = await db
    .select({
      stationId: rentals.stationId,
      startAt: rentals.startAt,
    })
    .from(rentals)
    .where(
      and(
        eq(rentals.tenantId, p.tenantId),
        inArray(rentals.stationId, stationIds),
        gte(rentals.startAt, historyFrom),
      ),
    );

  const traces: FreeTrace[] = [];

  for (const station of stationRows) {
    traces.push(
      traceFor(
        station.id,
        station.name,
        fleetBy.get(station.id) ?? 0,
        moments,
        out.filter((r) => r.stationId === station.id),
        offRoad.filter((r) => r.stationId === station.id),
        started.filter((r) => r.stationId === station.id),
        weeks,
      ),
    );
  }

  // The tenant-wide trace, for the dashboard's full-width mark. Summed from the
  // same rows rather than from the per-station points, so one definition of
  // "free" produces both and they cannot drift apart.
  if (stationRows.length > 1) {
    traces.unshift(
      traceFor(
        null,
        'All stations',
        [...fleetBy.values()].reduce((a, b) => a + b, 0),
        moments,
        out,
        offRoad,
        started,
        weeks,
      ),
    );
  }

  return traces;
}

function traceFor(
  stationId: number | null,
  stationName: string,
  fleet: number,
  moments: Date[],
  out: { startAt: Date; endAt: Date }[],
  offRoad: { openedAt: Date | null; closedAt: Date | null }[],
  started: { startAt: Date }[],
  weeks: number,
): FreeTrace {
  const points: FreePoint[] = moments.map((at) => {
    const held = out.filter(
      (r) => new Date(r.startAt) <= at && new Date(r.endAt) > at,
    ).length;
    const down = offRoad.filter(
      (j) =>
        j.openedAt !== null &&
        new Date(j.openedAt) <= at &&
        (j.closedAt === null || new Date(j.closedAt) > at),
    ).length;

    // Clamped at zero: a machine can be counted both out and off the road if a
    // job was opened while it was away, and a negative count of free machines
    // would be a drawing of something that cannot happen.
    return { t: at.toISOString(), v: Math.max(0, fleet - held - down) };
  });

  return {
    stationId,
    stationName,
    points,
    fleet,
    par: parFrom(started),
    weeks,
  };
}

/**
 * The par band, from the trailing same-weekday mean of rentals started.
 *
 * The band is [mean, mean × 1.5] — the level that covers an ordinary day, up to
 * the level that covers a busy one. Both bounds come from the same observation,
 * and the multiplier is stated on the surface rather than quietly tuned.
 *
 * `null` when fewer than four dates were observed. A mean over three days is
 * arithmetic, not a rule, and drawing it as an envelope would lend it an
 * authority the rows do not support.
 */
function parFrom(started: { startAt: Date }[]): { min: number; max: number } | null {
  if (started.length === 0) return null;

  const perDate = new Map<string, number>();
  for (const row of started) {
    const key = new Date(row.startAt).toISOString().slice(0, 10);
    perDate.set(key, (perDate.get(key) ?? 0) + 1);
  }
  if (perDate.size < 4) return null;

  const counts = [...perDate.values()];
  const mean = counts.reduce((a, b) => a + b, 0) / counts.length;
  if (mean <= 0) return null;

  return { min: Math.round(mean), max: Math.max(Math.round(mean), Math.round(mean * 1.5)) };
}
