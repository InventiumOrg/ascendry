/**
 * What a rental costs, and where that figure came from.
 *
 * Every amount here is **whole US cents**. A quote is computed once, at
 * confirmation, and stored on the rental: repricing a plan tomorrow must not
 * rewrite what somebody was quoted last week, which is also why `rate_plans`
 * carries `effective_from` and nothing is ever updated in place.
 *
 * A rate of `0` means **not offered**, not free. A station that rents by the
 * day and not by the hour sets `hourly_cents` to 0, and the quote then refuses
 * to price three hours by the hour rather than handing out a free scooter.
 */

import { and, asc, desc, eq, inArray, isNull, lte, or, sql } from 'drizzle-orm';

import { db } from '@/db';
import { ratePlans, stations, vehicleTypes } from '@/db/schema';
import { canPrice, stationScope, type Principal } from '@/lib/roles';
import { DAY_MS, HOUR_MS, WEEK_MS, hoursBetween } from './shared';

export type RatePlan = {
  id: number;
  vehicleTypeId: number;
  vehicleTypeName: string;
  stationId: number | null;
  stationName: string | null;
  hourlyCents: number;
  dailyCents: number;
  weeklyCents: number;
  lateFeeCentsPerHour: number;
  effectiveFrom: Date;
};

export async function listRatePlans(p: Principal): Promise<RatePlan[]> {
  const allowed = stationScope(p);
  const conditions = [eq(ratePlans.tenantId, p.tenantId)];
  if (allowed !== null) {
    if (allowed.length === 0) return [];
    // A tenant-wide plan (null station) applies to the caller's stations too,
    // so it must not be filtered out by a station list.
    conditions.push(
      or(isNull(ratePlans.stationId), inArray(ratePlans.stationId, allowed))!,
    );
  }

  return db
    .select({
      id: ratePlans.id,
      vehicleTypeId: ratePlans.vehicleTypeId,
      vehicleTypeName: vehicleTypes.name,
      stationId: ratePlans.stationId,
      stationName: stations.name,
      hourlyCents: ratePlans.hourlyCents,
      dailyCents: ratePlans.dailyCents,
      weeklyCents: ratePlans.weeklyCents,
      lateFeeCentsPerHour: ratePlans.lateFeeCentsPerHour,
      effectiveFrom: ratePlans.effectiveFrom,
    })
    .from(ratePlans)
    .innerJoin(vehicleTypes, eq(vehicleTypes.id, ratePlans.vehicleTypeId))
    .leftJoin(stations, eq(stations.id, ratePlans.stationId))
    .where(and(...conditions))
    .orderBy(asc(vehicleTypes.name), desc(ratePlans.effectiveFrom));
}

export async function createRatePlan(
  p: Principal,
  input: {
    vehicleTypeId: number;
    stationId?: number | null;
    hourlyCents: number;
    dailyCents: number;
    weeklyCents: number;
    lateFeeCentsPerHour: number;
    effectiveFrom?: Date;
  },
): Promise<number | null> {
  if (!canPrice(p)) return null;

  const [row] = await db
    .insert(ratePlans)
    .values({
      tenantId: p.tenantId,
      vehicleTypeId: input.vehicleTypeId,
      stationId: input.stationId ?? null,
      hourlyCents: input.hourlyCents,
      dailyCents: input.dailyCents,
      weeklyCents: input.weeklyCents,
      lateFeeCentsPerHour: input.lateFeeCentsPerHour,
      effectiveFrom: input.effectiveFrom ?? new Date(),
    })
    .returning({ id: ratePlans.id });
  return row?.id ?? null;
}

/**
 * The plan in force for a type at a station, at a moment.
 *
 * A plan naming the station beats a tenant-wide one; among equals the latest
 * `effective_from` not in the future wins. `null` means nobody has priced this
 * type, which a quote must report rather than paper over with a zero.
 */
export async function planFor(
  tenantId: number,
  vehicleTypeId: number,
  stationId: number,
  at: Date = new Date(),
): Promise<{
  id: number;
  hourlyCents: number;
  dailyCents: number;
  weeklyCents: number;
  lateFeeCentsPerHour: number;
} | null> {
  const [row] = await db
    .select({
      id: ratePlans.id,
      hourlyCents: ratePlans.hourlyCents,
      dailyCents: ratePlans.dailyCents,
      weeklyCents: ratePlans.weeklyCents,
      lateFeeCentsPerHour: ratePlans.lateFeeCentsPerHour,
    })
    .from(ratePlans)
    .where(
      and(
        eq(ratePlans.tenantId, tenantId),
        eq(ratePlans.vehicleTypeId, vehicleTypeId),
        or(isNull(ratePlans.stationId), eq(ratePlans.stationId, stationId))!,
        lte(ratePlans.effectiveFrom, at),
      ),
    )
    // Station-specific first, then most recently effective.
    .orderBy(
      sql`case when ${ratePlans.stationId} is null then 1 else 0 end`,
      desc(ratePlans.effectiveFrom),
    )
    .limit(1);

  return row ?? null;
}

export type QuoteLine = { unit: 'week' | 'day' | 'hour'; count: number; eachCents: number };

export type Quote =
  | {
      ok: true;
      hours: number;
      lines: QuoteLine[];
      priceCents: number;
      depositCents: number;
      /** The plan the figures came from, so a screen can name it. */
      planId: number;
      lateFeeCentsPerHour: number;
      dailyCents: number;
    }
  | { ok: false; reason: 'no-plan' | 'no-rate-for-duration' | 'no-type' };

/**
 * Price a window, choosing the cheapest way to express it.
 *
 * Twenty hours is usually cheaper as one day than as twenty hours, and eight
 * days cheaper as a week plus a day than as eight days — so the candidates are
 * built and the smallest wins. The customer is not asked to work out which
 * bracket to ask for, and the breakdown is returned so the screen can show the
 * arithmetic rather than a single total nobody can check.
 */
export async function quote(
  tenantId: number,
  vehicleTypeId: number,
  stationId: number,
  startAt: Date,
  dueAt: Date,
): Promise<Quote> {
  const [type] = await db
    .select({ depositCents: vehicleTypes.depositCents })
    .from(vehicleTypes)
    .where(and(eq(vehicleTypes.id, vehicleTypeId), eq(vehicleTypes.tenantId, tenantId)));
  if (!type) return { ok: false, reason: 'no-type' };

  const plan = await planFor(tenantId, vehicleTypeId, stationId, startAt);
  if (!plan) return { ok: false, reason: 'no-plan' };

  const hours = Math.max(1, hoursBetween(startAt, dueAt));
  const best = cheapest(hours, plan);
  if (!best) return { ok: false, reason: 'no-rate-for-duration' };

  return {
    ok: true,
    hours,
    lines: best.lines,
    priceCents: best.cents,
    depositCents: type.depositCents,
    planId: plan.id,
    lateFeeCentsPerHour: plan.lateFeeCentsPerHour,
    dailyCents: plan.dailyCents,
  };
}

type Rates = { hourlyCents: number; dailyCents: number; weeklyCents: number };

/**
 * The cheapest set of lines covering `hours`, or null when nothing is offered.
 *
 * Candidates rather than a single formula, because the brackets overlap: the
 * remainder after whole weeks and days can be cheaper rounded up to the next
 * unit than charged by the hour. Each candidate must cover the whole window —
 * never fewer hours than asked for — and a rate of 0 is skipped as not offered.
 */
function cheapest(
  hours: number,
  rates: Rates,
): { cents: number; lines: QuoteLine[] } | null {
  const WEEK_H = WEEK_MS / HOUR_MS;
  const DAY_H = DAY_MS / HOUR_MS;

  const candidates: { cents: number; lines: QuoteLine[] }[] = [];

  const push = (lines: QuoteLine[]) => {
    if (lines.some((l) => l.eachCents <= 0)) return;
    const covered =
      lines.reduce(
        (sum, l) =>
          sum + l.count * (l.unit === 'week' ? WEEK_H : l.unit === 'day' ? DAY_H : 1),
        0,
      );
    if (covered < hours) return;
    const cents = lines.reduce((sum, l) => sum + l.count * l.eachCents, 0);
    candidates.push({ cents, lines: lines.filter((l) => l.count > 0) });
  };

  const weeks = Math.floor(hours / WEEK_H);
  const afterWeeks = hours - weeks * WEEK_H;
  const days = Math.floor(afterWeeks / DAY_H);
  const loose = afterWeeks - days * DAY_H;

  const W = (n: number): QuoteLine => ({ unit: 'week', count: n, eachCents: rates.weeklyCents });
  const D = (n: number): QuoteLine => ({ unit: 'day', count: n, eachCents: rates.dailyCents });
  const H = (n: number): QuoteLine => ({ unit: 'hour', count: n, eachCents: rates.hourlyCents });

  // Exactly as it falls out: whole weeks, whole days, loose hours.
  push([W(weeks), D(days), H(loose)]);
  // The loose hours rounded up to one more day.
  if (loose > 0) push([W(weeks), D(days + 1)]);
  // Everything beyond whole weeks rounded up to one more week.
  if (days > 0 || loose > 0) push([W(weeks + 1)]);
  // No weekly rate in play: days and hours only.
  push([D(Math.ceil(hours / DAY_H))]);
  push([D(Math.floor(hours / DAY_H)), H(hours % DAY_H)]);
  // Hourly all the way, which is the only option for a short rental.
  push([H(hours)]);

  if (candidates.length === 0) return null;
  return candidates.reduce((a, b) => (b.cents < a.cents ? b : a));
}

/**
 * What a late return earns, from the hours past due.
 *
 * Capped at the daily rate for each whole day late. Uncapped, an hourly late
 * fee on a scooter forgotten for a fortnight exceeds the machine's value, which
 * is a figure no operator would actually charge and therefore not one this
 * product should print. The cap is a stated rule, not a silent one: the return
 * screen shows the hours, the rate and the cap that applied.
 */
export function lateFee(
  dueAt: Date,
  returnedAt: Date,
  rates: { lateFeeCentsPerHour: number; dailyCents: number },
): { hoursLate: number; cents: number; capped: boolean } {
  const hoursLate = hoursBetween(dueAt, returnedAt);
  if (hoursLate === 0 || rates.lateFeeCentsPerHour <= 0) {
    return { hoursLate, cents: 0, capped: false };
  }

  const raw = hoursLate * rates.lateFeeCentsPerHour;
  if (rates.dailyCents <= 0) return { hoursLate, cents: raw, capped: false };

  const daysLate = Math.ceil(hoursLate / 24);
  const cap = daysLate * rates.dailyCents;
  return { hoursLate, cents: Math.min(raw, cap), capped: raw > cap };
}
