/**
 * Does the domain layer agree with the rows?
 *
 * Every check here reads a figure through `src/server` and the same figure
 * through hand-written SQL, then compares them. That is the point: a dashboard
 * number is only worth showing if it can be reproduced from the ledger by
 * somebody who does not trust the code that drew it.
 *
 * It also checks the thing that matters most and is hardest to see on screen —
 * **scoping**. A counter member must not read the station across town, a
 * courier must see only their own jobs, a partner only their own referrals, and
 * a second tenant must be invisible from the first.
 *
 *     npx tsx scripts/verify-data-layer.ts
 */

import '../src/db/load-env';

import { and, eq, inArray, isNull, sql } from 'drizzle-orm';

import { db, pool } from '../src/db';
import {
  collateralCustody,
  memberships,
  rentals,
  stations,
  vehicles,
} from '../src/db/schema';
import type { Principal, Role } from '../src/lib/roles';
import { availabilityByType, freeVehicles } from '../src/server/availability';
import { downtime, utilisation, utilisationTotals } from '../src/server/capacity';
import { listJobs } from '../src/server/jobs';
import { listPartners } from '../src/server/partners';
import { principalFor } from '../src/server/principal';
import { quote } from '../src/server/pricing';
import { listRentals, rentalByReference } from '../src/server/rentals';
import { listStations } from '../src/server/stations';
import { listVehicles } from '../src/server/vehicles';

let failures = 0;
let checks = 0;

function check(name: string, condition: boolean, detail = '') {
  checks += 1;
  if (condition) {
    console.log(`  ok   ${name}${detail ? ` — ${detail}` : ''}`);
  } else {
    failures += 1;
    console.log(`  FAIL ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

function equal(name: string, actual: unknown, expected: unknown) {
  check(name, actual === expected, `got ${String(actual)}, expected ${String(expected)}`);
}

/**
 * Hand-written SQL, as rows.
 *
 * The whole point of this script is that the second number comes from a query
 * nobody wrote the domain layer around, so these stay raw strings rather than
 * going through Drizzle's query builder.
 */
async function raw<T>(query: Parameters<typeof db.execute>[0]): Promise<T[]> {
  const result = await db.execute(query);
  return (result as unknown as { rows: T[] }).rows;
}

/** The principal for a seeded role, so the checks run as a real person would. */
async function principalForUser(userId: string): Promise<Principal> {
  const p = await principalFor(userId);
  if (!p) throw new Error(`principalFor returned null for ${userId}`);
  return p;
}

async function principalForRole(role: Role): Promise<Principal> {
  const [row] = await db
    .select({ userId: memberships.userId })
    .from(memberships)
    .where(eq(memberships.role, role))
    .limit(1);
  if (!row) throw new Error(`No seeded membership with role ${role}`);
  const p = await principalFor(row.userId);
  if (!p) throw new Error(`principalFor returned null for ${role}`);
  return p;
}

async function main() {
  const admin = await principalForRole('admin');
  const counter = await principalForRole('station_member');
  const courier = await principalForRole('courier');
  const partner = await principalForRole('partner');

  console.log('\nscope');

  const allStations = await listStations(admin);
  const counterStations = await listStations(counter);
  check(
    'an admin reads every station',
    allStations.length === 3,
    `${allStations.length} stations`,
  );
  check(
    'a counter member reads only their assignment',
    counterStations.length === counter.assignedStationIds.length &&
      counterStations.every((s) => counter.assignedStationIds.includes(s.id)),
    `${counterStations.length} of ${allStations.length}`,
  );

  const counterVehicles = await listVehicles(counter);
  check(
    'a counter member reads no vehicle outside their station',
    counterVehicles.every((v) => counter.assignedStationIds.includes(v.homeStationId)),
    `${counterVehicles.length} vehicles`,
  );

  const courierJobs = await listJobs(courier);
  check(
    'a courier reads only jobs assigned to them',
    courierJobs.every((j) => j.assignedMembershipId === courier.membershipId),
    `${courierJobs.length} jobs`,
  );

  const partnerRentals = await listRentals(partner);
  check(
    'a partner reads only the rentals they referred',
    partnerRentals.length > 0 &&
      partnerRentals.every((r) => partner.assignedPartnerIds.includes(r.partnerId ?? -1)),
    `${partnerRentals.length} referrals`,
  );
  const partnerJobs = await listJobs(partner);
  equal('a partner reads no courier jobs at all', partnerJobs.length, 0);

  const partnerList = await listPartners(partner);
  equal('a partner reads only their own partner record', partnerList.length, 1);

  // A tenant that does not exist must return nothing rather than everything.
  const ghost: Principal = { ...admin, tenantId: admin.tenantId + 999 };
  const ghostVehicles = await listVehicles(ghost);
  equal('an unknown tenant reads no vehicles', ghostVehicles.length, 0);
  const ghostRentals = await listRentals(ghost);
  equal('an unknown tenant reads no rentals', ghostRentals.length, 0);

  // The checks above catch a query with no tenant filter at all. They cannot
  // catch one filtered on the wrong column, or joined to a parent whose tenant
  // differs — for that, somebody else's rows have to exist. The seed makes a
  // second small operator precisely so these four can be asked.
  const [neighbourTenant] = await raw<{ id: number }>(sql`
    select id from tenants where slug = 'hanoi-wheels'
  `);
  if (!neighbourTenant) {
    check('the neighbour tenant is seeded', false, 'run db:seed -- --reset');
  } else {
    const neighbourAdmin = await principalForUser('seed-neighbour-admin');

    const mine = await listVehicles(admin);
    const theirs = await listVehicles(neighbourAdmin);
    check(
      'two operators never see the same machine',
      mine.every((v) => !theirs.some((t) => t.id === v.id)) &&
        mine.length === 40 &&
        theirs.length === 4,
      `${mine.length} ours, ${theirs.length} theirs, 0 shared`,
    );

    const theirRentals = await listRentals(neighbourAdmin, { limit: 1000 });
    const ourRentals = await listRentals(admin, { limit: 1000 });
    check(
      'two operators never see the same rental',
      theirRentals.every((r) => !ourRentals.some((o) => o.id === r.id)) &&
        theirRentals.length === 1,
      `${ourRentals.length} ours, ${theirRentals.length} theirs`,
    );

    const theirStations = await listStations(neighbourAdmin);
    equal('a neighbour admin reads only their own station', theirStations.length, 1);

    // A reference is deliberately global: a guest holding a link has no tenant
    // context, so `rentalByReference` searches every tenant. What must hold is
    // that it resolves to the operator who owns it, and that two operators
    // never mint the same code — otherwise one guest's link shows another
    // operator's rental.
    const ourReference = ourRentals[0]?.reference ?? '';
    const resolved = await rentalByReference(ourReference);
    check(
      'a reference resolves to the operator that owns it',
      resolved !== null && resolved.tenantId === admin.tenantId,
      `${ourReference} → tenant ${resolved?.tenantId ?? 'none'}, ours is ${admin.tenantId}`,
    );

    const [{ collisions }] = await raw<{ collisions: number }>(sql`
      select count(*)::int as collisions from (
        select reference from rentals group by reference having count(distinct tenant_id) > 1
      ) t
    `);
    equal('no booking reference is shared by two operators', Number(collisions), 0);
  }

  console.log('\nledger truth');

  // The position a surface would draw must be the latest ledger row.
  const withPosition = (await listVehicles(admin)).filter((v) => v.positionAt);
  check('every vehicle has a reported position', withPosition.length === 40,
    `${withPosition.length} of 40`);

  const sample = withPosition[0];
  const latest = await raw<{ latitude: number; longitude: number; source: string }>(sql`
    select latitude, longitude, source, recorded_at
    from vehicle_positions
    where vehicle_id = ${sample.id}
    order by recorded_at desc limit 1
  `);
  const row = latest[0];
  check(
    'the position on the fleet list is the latest ledger row',
    Number(row.latitude) === Number(sample.latitude) &&
      Number(row.longitude) === Number(sample.longitude) &&
      row.source === sample.positionSource,
    `${sample.plate ?? 'no plate'} at ${row.latitude}, ${row.longitude} (${row.source})`,
  );

  // A rental's status must equal the fold of its events.
  const [{ disagreements }] = await raw<{ disagreements: number }>(sql`
    select count(*)::int as disagreements from rentals r
    where r.status = 'returned'
      and not exists (
        select 1 from rental_events e
        where e.rental_id = r.id and e.kind = 'returned'
      )
  `);
  equal('no returned rental lacks a return event', Number(disagreements), 0);

  const [{ outWithoutHandout }] = await raw<{ outWithoutHandout: number }>(sql`
    select count(*)::int as "outWithoutHandout" from rentals r
    where r.status = 'out'
      and not exists (
        select 1 from rental_events e
        where e.rental_id = r.id and e.kind = 'handed_out'
      )
  `);
  equal('no rental is out without a hand-out event', Number(outWithoutHandout), 0);

  console.log('\nfigures against hand-written SQL');

  // Revenue the domain layer reports against the same sum in SQL.
  const from = new Date(Date.now() - 30 * 86_400_000);
  const to = new Date();
  const rows = await utilisation(admin, { from, to });
  const totals = utilisationTotals(rows);

  // Scoped to the principal's own tenant. Without that clause this control
  // query sums the whole table and "disagrees" with a correctly scoped domain
  // function — which is the failure the second seeded tenant is here to expose,
  // and it belongs in the test, not in the code under test.
  const [{ sqlRevenue }] = await raw<{ sqlRevenue: number }>(sql`
    select coalesce(sum(price_cents + delivery_fee_cents + late_fee_cents), 0)::int
      as "sqlRevenue"
    from rentals
    where tenant_id = ${admin.tenantId}
      and status in ('out', 'returned')
      and start_at >= ${from.toISOString()}::timestamptz
      and start_at < ${to.toISOString()}::timestamptz
  `);

  equal(
    'utilisation revenue equals the same sum in SQL',
    totals.revenueCents,
    Number(sqlRevenue),
  );

  check(
    'utilisation is a percentage of available hours, not calendar hours',
    rows.every((r) => r.utilisationPct >= 0 && r.utilisationPct <= 100),
    `median ${totals.medianPct}%, ${totals.idle} idle of ${totals.fleet}`,
  );

  // Outstanding collateral: the figure the dashboard surfaces.
  const [{ held }] = await raw<{ held: number }>(sql`
    select count(*)::int as held from collateral_custody
    where returned_at is null and tenant_id = ${admin.tenantId}
  `);
  const heldFromDomain = (await listRentals(admin, { limit: 1_000_000 })).reduce(
    (sum, r) => sum + r.heldDocuments,
    0,
  );
  equal('documents still held match the custody ledger', heldFromDomain, Number(held));

  console.log('\nrules');

  // Availability must never exceed the fleet it is counted from.
  const avail = await availabilityByType(admin, { startAt: new Date(), dueAt: new Date(Date.now() + 86_400_000) });
  check(
    'availability never exceeds the fleet it came from',
    avail.every((a) => a.available <= a.fleet),
    `${avail.reduce((s, a) => s + a.available, 0)} free of ${avail.reduce((s, a) => s + a.fleet, 0)}`,
  );

  // A machine on a ramp is never offered.
  const [{ onRamp }] = await raw<{ onRamp: number }>(sql`
    select count(*)::int as "onRamp" from vehicles
    where status = 'maintenance' and tenant_id = ${admin.tenantId}
  `);
  const report = await downtime(admin);
  check(
    'downtime counts the machines actually out of play',
    report.outOfPlayNow === Number(onRamp),
    `${report.outOfPlayNow} out of play, ${report.items.length} items on the list`,
  );
  check(
    'the downtime list names papers as well as parts',
    report.items.some((i) => i.reason === 'registration' || i.reason === 'insurance'),
    `${report.items.filter((i) => i.reason === 'registration' || i.reason === 'insurance').length} paper items`,
  );

  // Pricing: a day must never cost more than the hours that make it up.
  const [type] = await raw<{ id: number }>(sql`
    select id from vehicle_types order by id limit 1
  `);
  const typeId = Number(type.id);
  const stationId = allStations[0].id;
  const start = new Date();
  const dayQuote = await quote(admin.tenantId, typeId, stationId, start, new Date(start.getTime() + 24 * 3_600_000));
  const hoursQuote = await quote(admin.tenantId, typeId, stationId, start, new Date(start.getTime() + 20 * 3_600_000));
  check(
    'a shorter rental never costs more than a longer one',
    dayQuote.ok && hoursQuote.ok && hoursQuote.priceCents <= dayQuote.priceCents,
    dayQuote.ok && hoursQuote.ok
      ? `20 h costs ${hoursQuote.priceCents}c, 24 h costs ${dayQuote.priceCents}c`
      : 'no plan',
  );

  const weekQuote = await quote(admin.tenantId, typeId, stationId, start, new Date(start.getTime() + 7 * 24 * 3_600_000));
  check(
    'a week is cheaper than seven days bought separately',
    weekQuote.ok && dayQuote.ok && weekQuote.priceCents < dayQuote.priceCents * 7,
    weekQuote.ok && dayQuote.ok
      ? `week ${weekQuote.priceCents}c against ${dayQuote.priceCents * 7}c`
      : '',
  );

  // The public reference link.
  const anyRental = (await listRentals(admin, { limit: 1 }))[0];
  const byRef = await rentalByReference(anyRental.reference);
  check(
    'a rental is reachable by its public reference',
    byRef?.id === anyRental.id,
    anyRental.reference,
  );
  const nonsense = await rentalByReference('ZZZZZZ');
  check('a reference nobody owns returns nothing', nonsense === null);

  // A raw `sql` fragment carries no column, so Drizzle has nothing to read a
  // Date off and hands back the string the driver sent. `freeVehicles` declared
  // `lastMovedAt: Date | null` and returned a string, which the typechecker and
  // the build both believed; the confirm form called `.toISOString()` on it and
  // every requested rental's page died in the browser. Only a row catches this.
  const waiting = (await listRentals(admin, { status: 'requested', limit: 1 }))[0];
  if (waiting) {
    const free = await freeVehicles(
      admin,
      { startAt: waiting.startAt, dueAt: waiting.dueAt },
      { stationId: waiting.stationId, vehicleTypeId: waiting.vehicleTypeId },
    );
    check(
      'freeVehicles gives lastMovedAt as a Date, not the driver string',
      free.every((v) => v.lastMovedAt === null || v.lastMovedAt instanceof Date),
      `${free.length} free for ${waiting.reference}`,
    );
  }

  console.log(
    `\n${checks - failures}/${checks} checks passed${failures ? ` — ${failures} FAILED` : ''}\n`,
  );
  if (failures > 0) process.exitCode = 1;
}

main()
  .then(() => pool.end())
  .catch(async (error) => {
    console.error(error);
    await pool.end();
    process.exit(1);
  });
