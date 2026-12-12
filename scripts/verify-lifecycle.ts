/**
 * One rental, all the way through, against the real domain functions.
 *
 * `verify-data-layer.ts` reads; this one writes. It books a rental that is
 * already overdue by the time it is returned, then walks it: requested with no
 * machine assigned, confirmed and a machine reserved, handed out with the
 * physical documents taken, returned late with the fee charged and the
 * documents released. Each step asserts the things that have to move together —
 * the rental's status, the machine's status, the custody ledger and the event
 * chain — because a transaction that writes three of those four is the kind of
 * bug that only shows up at a counter.
 *
 * It leaves its rental behind. Run `npm run db:seed -- --reset` afterwards if
 * you want the seeded story back exactly as it was.
 */

import '../src/db/load-env';
import { eq, sql } from 'drizzle-orm';
import { db, pool } from '../src/db';
import { collateralCustody, memberships, vehicles } from '../src/db/schema';
import { principalFor } from '../src/server/principal';
import { request, confirm, handOut, returnRental, rentalByReference, eventsOf } from '../src/server/rentals';
import { listStations } from '../src/server/stations';

let failures = 0;
function check(name: string, ok: boolean, detail = '') {
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failures += 1;
}

async function main() {
  const [row] = await db.select({ userId: memberships.userId }).from(memberships)
    .where(eq(memberships.role, 'admin')).limit(1);
  const p = (await principalFor(row.userId))!;
  const stations = await listStations(p);
  const station = stations[0];

  const [type] = await db.execute(sql`select id from vehicle_types where tenant_id = ${p.tenantId} order by id limit 1`)
    .then((r: any) => r.rows ?? r);

  const [cust] = await db.execute(sql`select id from customers where tenant_id = ${p.tenantId} order by id limit 1`)
    .then((r: any) => r.rows ?? r);

  // A rental that is already late by the time it is returned.
  const startAt = new Date(Date.now() - 50 * 3600_000);
  const dueAt = new Date(Date.now() - 5 * 3600_000);

  console.log('\ntraditional flow, returned late');
  const made = await request({
    tenantId: p.tenantId,
    customerId: Number((cust as any).id),
    stationId: station.id,
    vehicleTypeId: Number((type as any).id),
    flow: 'traditional',
    pickup: 'station',
    dropoff: 'station',
    startAt,
    dueAt,
  });
  check('a rental can be requested', made.ok, made.ok ? made.reference : (made as any).reason);
  if (!made.ok) { await pool.end(); process.exit(1); }

  let r = await rentalByReference(made.reference);
  check('it lands as requested with no machine assigned', r!.status === 'requested' && r!.vehicleId === null,
    `status=${r!.status} vehicle=${r!.vehicleId ?? 'none'}`);

  const conf = await confirm(p, r!.id);
  r = await rentalByReference(made.reference);
  check('confirming assigns a machine', conf.ok && r!.vehicleId !== null, `vehicle=${r!.vehicleId ?? 'none'}`);

  const [v0] = await db.select({ status: vehicles.status }).from(vehicles).where(eq(vehicles.id, r!.vehicleId!));
  check('the assigned machine is reserved, not still available', v0.status === 'reserved', `status=${v0.status}`);

  const out = await handOut(p, r!.id, { odometerKm: 12_345, fuelPct: 95, collateral: ['national_id', 'driver_licence'] });
  r = await rentalByReference(made.reference);
  const [v1] = await db.select({ status: vehicles.status }).from(vehicles).where(eq(vehicles.id, r!.vehicleId!));
  check('handing out puts it on the road', out.ok && r!.status === 'out' && v1.status === 'rented',
    `rental=${r!.status} vehicle=${v1.status}`);

  const held = await db.select({ n: sql<number>`count(*)::int` }).from(collateralCustody)
    .where(sql`${collateralCustody.rentalId} = ${r!.id} and ${collateralCustody.returnedAt} is null`);
  check('both physical documents are recorded as held', Number(held[0].n) === 2, `${held[0].n} held`);

  const priceBefore = r!.priceCents;
  const back = await returnRental(p, r!.id, { odometerKm: 12_420, fuelPct: 60, releaseCollateral: true });
  r = await rentalByReference(made.reference);
  const [v2] = await db.select({ status: vehicles.status }).from(vehicles).where(eq(vehicles.id, r!.vehicleId!));

  check('returning closes the rental and frees the machine', back.ok && r!.status === 'returned' && v2.status === 'available',
    `rental=${r!.status} vehicle=${v2.status}`);
  check('five hours late earns a late fee', r!.lateFeeCents > 0,
    `late fee ${r!.lateFeeCents}c on a price of ${priceBefore}c`);

  const stillHeld = await db.select({ n: sql<number>`count(*)::int` }).from(collateralCustody)
    .where(sql`${collateralCustody.rentalId} = ${r!.id} and ${collateralCustody.returnedAt} is null`);
  check('the documents are given back', Number(stillHeld[0].n) === 0, `${stillHeld[0].n} still held`);

  const evs = await eventsOf(p, r!.id);
  const kinds = evs.map((e) => e.kind);
  check('the event chain is the whole story',
    ['requested', 'confirmed', 'assigned', 'handed_out', 'returned'].every((k) => kinds.includes(k)),
    kinds.join(' → '));

  console.log(`\n${failures === 0 ? 'lifecycle intact' : `${failures} FAILED`}`);
  await pool.end();
  process.exit(failures === 0 ? 0 : 1);
}

main().catch(async (e) => { console.error(e); await pool.end(); process.exit(1); });
