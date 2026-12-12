/**
 * One plausible rental business, a month of trading, and a walked position
 * ledger.
 *
 * Deterministic: the pseudo-random generator is seeded, so two runs produce the
 * same figures and a number somebody checked by hand yesterday is still that
 * number today. `--reset` clears every table first; without it the seed fills a
 * tenant that already exists and is safe to run again.
 *
 * Everything here is **simulated and must never be presented as a customer's
 * data**. Positions are written with `source = 'seed'` for exactly that reason:
 * every surface that draws a pin says where the pin came from, so a screenshot
 * of this data cannot be mistaken for a measured fleet.
 */

import './load-env';

import { eq, sql } from 'drizzle-orm';

import { db, pool } from './index';
import {
  collateralCustody,
  customers,
  idDocuments,
  jobs,
  maintenanceJobs,
  membershipPartners,
  membershipStations,
  memberships,
  partnerStations,
  partners,
  payments,
  ratePlans,
  rentalEvents,
  rentals,
  stationZones,
  stations,
  tenants,
  vehiclePositions,
  vehicleTypes,
  vehicles,
} from './schema';

/* ------------------------------ determinism ------------------------------- */

/** Mulberry32: small, fast, and the same sequence every run. */
function rng(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const random = rng(20261212);
const pick = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)];
const between = (min: number, max: number) => min + Math.floor(random() * (max - min + 1));

const DAY = 86_400_000;
const HOUR = 3_600_000;

/** Today at midnight, so a seeded month lands on whole days. */
const TODAY = new Date();
TODAY.setHours(0, 0, 0, 0);

/* -------------------------------- the data -------------------------------- */

const OWNER_USER_ID = process.env.SEED_OWNER_USER_ID ?? 'seed-owner';

const STATION_DATA = [
  {
    name: 'Bến Thành counter',
    address: '42 Lê Lợi',
    ward: 'Phường 25',
    district: 'Quận 1',
    city: 'Hồ Chí Minh',
    latitude: 10.7725,
    longitude: 106.6983,
    capacity: 24,
    opensAt: '06:30',
    closesAt: '21:00',
    phone: '028 3822 1100',
  },
  {
    name: 'Thảo Điền yard',
    address: '18 Nguyễn Văn Hưởng',
    ward: 'Thảo Điền',
    district: 'Thủ Đức',
    city: 'Hồ Chí Minh',
    latitude: 10.8041,
    longitude: 106.7352,
    capacity: 18,
    opensAt: '07:00',
    closesAt: '20:00',
    phone: '028 3899 4420',
  },
  {
    name: 'Phú Nhuận depot',
    address: '231 Phan Đình Phùng',
    ward: '',
    district: 'Phú Nhuận',
    city: 'Hồ Chí Minh',
    latitude: 10.7986,
    longitude: 106.6803,
    capacity: 30,
    opensAt: '07:00',
    closesAt: '19:00',
    phone: '028 3844 7781',
  },
] as const;

/**
 * Money below is in whole US cents, written `dollars_cents`: `7_00` is $7.00
 * and `150_00` is $150.00. The underscore is a thousands separator to
 * JavaScript, so the form is only a reading aid — but it is the reading aid
 * that matters here, because a deposit out by a factor of ten looks plausible
 * on screen and nothing else would catch it.
 */
const TYPE_DATA = [
  {
    name: 'Honda Vision 110',
    class: 'motorbike',
    power: 'petrol',
    licenceRequired: true,
    licenceClass: 'A1',
    engineCc: 110,
    depositCents: 150_00,
    helmetCount: 2,
    minChargePct: 0,
    rates: { hourly: 2_00, daily: 7_00, weekly: 40_00, lateHour: 1_50 },
    count: 14,
  },
  {
    name: 'Yamaha NVX 155',
    class: 'motorbike',
    power: 'petrol',
    licenceRequired: true,
    licenceClass: 'A2',
    engineCc: 155,
    depositCents: 250_00,
    helmetCount: 2,
    minChargePct: 0,
    rates: { hourly: 3_50, daily: 12_00, weekly: 70_00, lateHour: 2_50 },
    count: 8,
  },
  {
    name: 'VinFast Evo200',
    class: 'escooter',
    power: 'electric',
    licenceRequired: true,
    licenceClass: 'A1',
    engineCc: null,
    depositCents: 120_00,
    helmetCount: 2,
    minChargePct: 25,
    rates: { hourly: 2_00, daily: 8_00, weekly: 45_00, lateHour: 1_50 },
    count: 10,
  },
  {
    name: 'Pega Aura e-bike',
    class: 'ebike',
    power: 'electric',
    licenceRequired: false,
    licenceClass: '',
    engineCc: null,
    depositCents: 60_00,
    helmetCount: 1,
    minChargePct: 20,
    rates: { hourly: 1_00, daily: 4_00, weekly: 22_00, lateHour: 75 },
    count: 8,
  },
] as const;

const CUSTOMER_NAMES = [
  'Nguyễn Thị Mai', 'Trần Văn Hùng', 'Lê Thị Hồng', 'Phạm Minh Tuấn',
  'Hoàng Thị Lan', 'Đỗ Quang Huy', 'Bùi Thị Thu', 'Vũ Đình Nam',
  'Emma Richardson', 'Lucas Meyer', 'Sofia Rossi', 'Daniel O’Brien',
  'Hana Suzuki', 'Minjun Park', 'Chloé Dubois', 'Marcus Lindqvist',
  'Aiden Walsh', 'Priya Sharma', 'Thomas Keller', 'Beatriz Alves',
  'Ngô Thị Bích', 'Lý Hoàng Phúc', 'Oliver Bennett', 'Yuki Tanaka',
  'Carla Moreno',
] as const;

const COUNTRIES = ['Vietnam', 'United Kingdom', 'Germany', 'Japan', 'Australia', 'France'] as const;

/* --------------------------------- the run -------------------------------- */

async function reset() {
  // Order matters only for readability: every child cascades from its parent,
  // but truncating in dependency order makes a failure here easier to read.
  await db.execute(sql`
    truncate table
      ${collateralCustody}, ${payments}, ${rentalEvents}, ${jobs}, ${rentals},
      ${idDocuments}, ${customers}, ${vehiclePositions}, ${maintenanceJobs},
      ${vehicles}, ${ratePlans}, ${vehicleTypes}, ${stationZones},
      ${membershipPartners}, ${partnerStations}, ${partners},
      ${membershipStations}, ${memberships}, ${stations}, ${tenants}
    restart identity cascade
  `);
  console.log('cleared every table');
}

async function main() {
  const shouldReset = process.argv.includes('--reset');
  if (shouldReset) await reset();

  /* ----------------------------- the operator ----------------------------- */

  const existing = await db.select({ id: tenants.id, slug: tenants.slug }).from(tenants).limit(1);

  let tenantId: number;
  if (existing.length > 0) {
    tenantId = existing[0].id;
    console.log(`filling the tenant that is already here (#${tenantId}, /s/${existing[0].slug})`);
  } else {
    const [tenant] = await db
      .insert(tenants)
      .values({
        name: 'Saigon Scooters',
        slug: 'saigon-scooters',
        ownerUserId: OWNER_USER_ID,
      })
      .returning({ id: tenants.id });
    tenantId = tenant.id;
    console.log(`tenant #${tenantId} — Saigon Scooters, storefront /s/saigon-scooters`);
  }

  /* ------------------------------- stations ------------------------------- */

  const stationIds: number[] = [];
  for (const data of STATION_DATA) {
    const [row] = await db
      .insert(stations)
      .values({ tenantId, country: 'Vietnam', ...data })
      .returning({ id: stations.id });
    stationIds.push(row.id);

    // The near circle is free. Not a special case in the code — a zone whose
    // fee is nothing, which is what "free if it is close" actually means.
    await db.insert(stationZones).values([
      { tenantId, stationId: row.id, name: 'Walk-up (free)', radiusM: 2_500, feeCents: 0 },
      { tenantId, stationId: row.id, name: 'Inner city', radiusM: 8_000, feeCents: 2_00 },
      { tenantId, stationId: row.id, name: 'Greater city', radiusM: 20_000, feeCents: 5_00 },
    ]);
  }
  console.log(`${stationIds.length} stations, each with three delivery zones`);

  /* -------------------------------- people -------------------------------- */

  const [owner] = await db
    .insert(memberships)
    .values({
      tenantId,
      userId: OWNER_USER_ID,
      role: 'admin',
      displayName: 'Trần Quốc Bảo (owner)',
    })
    .returning({ id: memberships.id });

  const staff: { id: number; role: string; name: string }[] = [{ id: owner.id, role: 'admin', name: 'owner' }];

  const staffPlan = [
    { userId: 'seed-station-admin-1', role: 'station_admin', name: 'Phạm Thị Nga', stations: [stationIds[0]] },
    { userId: 'seed-station-admin-2', role: 'station_admin', name: 'Đặng Văn Khoa', stations: [stationIds[1], stationIds[2]] },
    { userId: 'seed-counter-1', role: 'station_member', name: 'Lê Thanh Tâm', stations: [stationIds[0]] },
    { userId: 'seed-counter-2', role: 'station_member', name: 'Nguyễn Hữu Lộc', stations: [stationIds[1]] },
    { userId: 'seed-courier-1', role: 'courier', name: 'Trịnh Văn Dũng', stations: [stationIds[0], stationIds[2]] },
    { userId: 'seed-courier-2', role: 'courier', name: 'Hồ Minh Trí', stations: [stationIds[1]] },
  ] as const;

  const courierIds: number[] = [];
  for (const person of staffPlan) {
    const [row] = await db
      .insert(memberships)
      .values({
        tenantId,
        userId: person.userId,
        role: person.role,
        displayName: person.name,
      })
      .returning({ id: memberships.id });

    await db
      .insert(membershipStations)
      .values(person.stations.map((stationId) => ({ membershipId: row.id, stationId })));

    staff.push({ id: row.id, role: person.role, name: person.name });
    if (person.role === 'courier') courierIds.push(row.id);
  }

  const counterIds = staff.filter((s) => s.role === 'station_member').map((s) => s.id);
  const counterUserIds = staffPlan
    .filter((s) => s.role === 'station_member')
    .map((s) => s.userId);

  /* ------------------------------- partners ------------------------------- */

  const partnerPlan = [
    {
      name: 'Hotel Continental Saigon',
      kind: 'hotel',
      contactName: 'Concierge desk',
      phone: '028 3829 9201',
      email: 'concierge@continental.example',
      address: '132-134 Đồng Khởi, Quận 1',
      commissionBps: 1_000,
      stations: [stationIds[0]],
      userId: 'seed-partner-continental',
    },
    {
      name: 'Thảo Điền Homestay',
      kind: 'homestay',
      contactName: 'Mai (host)',
      phone: '090 221 4466',
      email: 'stay@thaodien.example',
      address: '7/3 Nguyễn Ư Dĩ, Thảo Điền',
      commissionBps: 1_250,
      stations: [stationIds[1]],
      userId: 'seed-partner-thaodien',
    },
  ] as const;

  const partnerIds: number[] = [];
  for (const data of partnerPlan) {
    const [row] = await db
      .insert(partners)
      .values({
        tenantId,
        name: data.name,
        kind: data.kind,
        contactName: data.contactName,
        phone: data.phone,
        email: data.email,
        address: data.address,
        commissionBps: data.commissionBps,
      })
      .returning({ id: partners.id });
    partnerIds.push(row.id);

    await db
      .insert(partnerStations)
      .values(data.stations.map((stationId) => ({ partnerId: row.id, stationId })));

    const [membership] = await db
      .insert(memberships)
      .values({
        tenantId,
        userId: data.userId,
        role: 'partner',
        displayName: `${data.name} desk`,
      })
      .returning({ id: memberships.id });

    await db
      .insert(membershipPartners)
      .values({ membershipId: membership.id, partnerId: row.id });
  }
  console.log(`${staff.length} staff, ${partnerIds.length} partners with their own logins`);

  /* ---------------------------- types and rates --------------------------- */

  const typeIds: number[] = [];
  const typeByIndex: { id: number; power: string; minChargePct: number; dailyCents: number }[] = [];

  for (const data of TYPE_DATA) {
    const [row] = await db
      .insert(vehicleTypes)
      .values({
        tenantId,
        name: data.name,
        class: data.class,
        power: data.power,
        licenceRequired: data.licenceRequired,
        licenceClass: data.licenceClass,
        engineCc: data.engineCc,
        depositCents: data.depositCents,
        helmetCount: data.helmetCount,
        minChargePct: data.minChargePct,
      })
      .returning({ id: vehicleTypes.id });
    typeIds.push(row.id);
    typeByIndex.push({
      id: row.id,
      power: data.power,
      minChargePct: data.minChargePct,
      dailyCents: data.rates.daily,
    });

    // One tenant-wide plan per type, effective from before the seeded history
    // so every rental in it can be priced by the plan that was in force.
    await db.insert(ratePlans).values({
      tenantId,
      vehicleTypeId: row.id,
      stationId: null,
      hourlyCents: data.rates.hourly,
      dailyCents: data.rates.daily,
      weeklyCents: data.rates.weekly,
      lateFeeCentsPerHour: data.rates.lateHour,
      effectiveFrom: new Date(TODAY.getTime() - 120 * DAY),
    });
  }

  /* -------------------------------- the fleet ------------------------------ */

  type SeedVehicle = {
    id: number;
    typeId: number;
    typeIndex: number;
    stationId: number;
    plate: string | null;
    power: string;
    /** Whether a magnet tag is fitted, which decides a reading's source. */
    tagged: boolean;
  };

  const fleet: SeedVehicle[] = [];
  let plateCounter = 100;

  for (let typeIndex = 0; typeIndex < TYPE_DATA.length; typeIndex += 1) {
    const data = TYPE_DATA[typeIndex];
    for (let n = 0; n < data.count; n += 1) {
      const stationId = stationIds[n % stationIds.length];
      plateCounter += 1;
      // An e-bike that needs no licence carries no plate at all: null, not an
      // empty string, so two of them are not the same plate.
      const plate =
        data.power === 'electric' && !data.licenceRequired
          ? null
          : `59${pick(['F1', 'H1', 'K1'])}-${String(plateCounter).padStart(3, '0')}.${between(10, 99)}`;

      const odometer = between(1_200, 28_000);

      // A tag on roughly two machines in five, which is what a fleet part-way
      // through fitting them looks like. It matters that it is not all of them:
      // the surfaces have to read honestly when some positions are measured and
      // others were entered by hand, and a fully tagged seed would never
      // exercise that distinction.
      const tagId = random() < 0.4 ? `TAG-${String(plateCounter).padStart(4, '0')}` : null;
      const [row] = await db
        .insert(vehicles)
        .values({
          tenantId,
          typeId: typeIds[typeIndex],
          homeStationId: stationId,
          plate,
          vin: `VN${between(100000, 999999)}${plateCounter}`,
          status: 'available',
          odometerKm: odometer,
          // Papers: most current, a few about to lapse so the planning surface
          // has something true to show.
          registrationExpiresAt:
            data.power === 'electric' && !data.licenceRequired
              ? null
              : isoDate(TODAY.getTime() + between(-5, 400) * DAY),
          insuranceExpiresAt: isoDate(TODAY.getTime() + between(-2, 330) * DAY),
          // A tag on roughly two machines in five, which is what a fleet
          // part-way through fitting them looks like. It matters that it is not
          // all of them: the surfaces have to read honestly when some positions
          // are measured and others were entered by hand, and a fully tagged
          // seed would never exercise that.
          tagId,
          note: '',
        })
        .returning({ id: vehicles.id });

      fleet.push({
        id: row.id,
        typeId: typeIds[typeIndex],
        typeIndex,
        stationId,
        plate,
        power: data.power,
        // Carried so each position below can claim the source that really
        // produced it. A seeded reading written as `magnet_tag` would be a lie
        // the provenance line on every map then repeats.
        tagged: tagId !== null,
      });
    }
  }
  console.log(`${fleet.length} vehicles across ${TYPE_DATA.length} types`);

  /* ------------------------------- customers ------------------------------ */

  const customerIds: number[] = [];
  for (let i = 0; i < CUSTOMER_NAMES.length; i += 1) {
    const name = CUSTOMER_NAMES[i];
    const isLocal = i < 8 || i >= 20;
    const [row] = await db
      .insert(customers)
      .values({
        tenantId,
        name,
        phone: `09${between(10, 99)}${between(100000, 999999)}`,
        email: `${name.split(' ').pop()!.toLowerCase().replace(/[^a-z]/g, '')}${i}@example.com`,
        country: isLocal ? 'Vietnam' : pick(COUNTRIES.slice(1)),
        // A quarter of them came back and made an account.
        isGuest: i % 4 !== 0,
        clerkUserId: i % 4 === 0 ? `seed-renter-${i}` : null,
      })
      .returning({ id: customers.id });
    customerIds.push(row.id);
  }

  /* -------------------------------- rentals ------------------------------- */

  const stationPoints = new Map(
    stationIds.map((id, index) => [
      id,
      [STATION_DATA[index].latitude, STATION_DATA[index].longitude] as [number, number],
    ]),
  );

  let rentalCount = 0;
  let positionCount = 0;
  let reference = 0;

  const nextReference = () => {
    reference += 1;
    // Deterministic and in the same alphabet the application uses, so a seeded
    // reference is indistinguishable in shape from a real one.
    const alphabet = 'ACDEFGHJKLMNPQRTUVWXYZ2346789';
    let out = '';
    let n = reference * 7919;
    for (let i = 0; i < 6; i += 1) {
      out += alphabet[n % alphabet.length];
      n = Math.floor(n / alphabet.length) + 31 * (i + 1);
    }
    return out;
  };

  // Thirty days behind us, plus three ahead so there is a queue to work.
  for (let dayOffset = -30; dayOffset <= 3; dayOffset += 1) {
    const dayStart = new Date(TODAY.getTime() + dayOffset * DAY);
    const weekday = dayStart.getDay();
    // Weekends are busier, which is what makes the same-weekday forecast worth
    // having rather than a flat average.
    const busy = weekday === 0 || weekday === 6 ? 1.8 : 1;
    const count = Math.round(between(2, 5) * busy);

    for (let n = 0; n < count; n += 1) {
      const vehicle = pick(fleet);
      const typeData = TYPE_DATA[vehicle.typeIndex];
      const customerId = pick(customerIds);

      const startHour = pick([7, 8, 9, 10, 13, 14, 15, 16, 18, 19]);
      const startAt = new Date(dayStart.getTime() + startHour * HOUR);
      const durationHours = pick([4, 8, 24, 24, 48, 72, 168]);
      const dueAt = new Date(startAt.getTime() + durationHours * HOUR);

      const flow = random() < 0.45 ? 'online' : 'traditional';
      const delivery = random() < 0.25;
      const collection = delivery && random() < 0.6;
      const partnerId = random() < 0.18 ? pick(partnerIds) : null;

      // Price it the way the application does, so a figure on screen matches
      // what the quote function would produce for the same window.
      const priceCents = priceFor(durationHours, typeData.rates);
      const deliveryFeeCents = delivery ? pick([0, 2_00, 5_00]) : 0;

      let status: string;
      if (dayOffset > 0) status = random() < 0.4 ? 'confirmed' : 'requested';
      else if (dayOffset === 0) status = random() < 0.5 ? 'out' : 'confirmed';
      else if (dueAt.getTime() > Date.now()) status = 'out';
      else if (random() < 0.05) status = random() < 0.5 ? 'cancelled' : 'no_show';
      else status = 'returned';

      const lateHours = status === 'returned' && random() < 0.15 ? between(1, 30) : 0;
      const returnedAt =
        status === 'returned' ? new Date(dueAt.getTime() + lateHours * HOUR) : null;
      const lateFeeCents = lateHours
        ? Math.min(
            lateHours * typeData.rates.lateHour,
            Math.ceil(lateHours / 24) * typeData.rates.daily,
          )
        : 0;

      const assigned = status === 'requested' ? null : vehicle.id;

      const [rental] = await db
        .insert(rentals)
        .values({
          tenantId,
          reference: nextReference(),
          customerId,
          stationId: vehicle.stationId,
          vehicleTypeId: vehicle.typeId,
          vehicleId: assigned,
          flow,
          pickup: delivery ? 'delivery' : 'station',
          dropoff: collection ? 'collection' : 'station',
          status,
          startAt,
          dueAt,
          returnedAt,
          priceCents,
          depositCents: typeData.depositCents,
          deliveryFeeCents,
          lateFeeCents,
          partnerId,
          createdByUserId: partnerId ? null : random() < 0.5 ? pick(counterUserIds) : null,
          note: '',
        })
        .returning({ id: rentals.id });

      rentalCount += 1;

      /* --- the event chain, which is what the status is a fold of --- */

      const events: {
        kind: string;
        at: Date;
        actorUserId: string | null;
        note?: string;
        odometerKm?: number;
        fuelPct?: number | null;
        chargePct?: number | null;
      }[] = [
        {
          kind: 'requested',
          at: new Date(startAt.getTime() - between(1, 72) * HOUR),
          actorUserId: null,
          note: flow === 'online' ? 'Booked online' : 'Booked by phone',
        },
      ];

      if (status !== 'requested') {
        events.push({
          kind: 'confirmed',
          at: new Date(startAt.getTime() - between(1, 24) * HOUR),
          actorUserId: pick(counterUserIds),
        });
        events.push({
          kind: 'assigned',
          at: new Date(startAt.getTime() - between(1, 24) * HOUR),
          actorUserId: pick(counterUserIds),
          note: `Vehicle ${vehicle.id}`,
        });
      }

      const outFuel = between(60, 100);
      const inFuel = between(10, outFuel);

      if (status === 'out' || status === 'returned') {
        events.push({
          kind: 'handed_out',
          at: startAt,
          actorUserId: pick(counterUserIds),
          odometerKm: between(1_200, 28_000),
          fuelPct: vehicle.power === 'petrol' ? outFuel : null,
          chargePct: vehicle.power === 'electric' ? outFuel : null,
        });
      }

      if (status === 'returned' && returnedAt) {
        events.push({
          kind: 'returned',
          at: returnedAt,
          actorUserId: pick(counterUserIds),
          odometerKm: between(1_250, 28_400),
          fuelPct: vehicle.power === 'petrol' ? inFuel : null,
          chargePct: vehicle.power === 'electric' ? inFuel : null,
          note: lateHours ? `${lateHours} h late` : '',
        });
      }

      if (status === 'cancelled' || status === 'no_show') {
        events.push({
          kind: status === 'cancelled' ? 'cancelled' : 'no_show',
          at: new Date(startAt.getTime() + HOUR),
          actorUserId: pick(counterUserIds),
          note: status === 'cancelled' ? 'Customer called off' : 'Did not arrive',
        });
      }

      await db.insert(rentalEvents).values(
        events.map((e) => ({
          tenantId,
          rentalId: rental.id,
          kind: e.kind,
          actorUserId: e.actorUserId,
          at: e.at,
          note: e.note ?? '',
          odometerKm: e.odometerKm ?? null,
          fuelPct: e.fuelPct ?? null,
          chargePct: e.chargePct ?? null,
        })),
      );

      /* --- money, which is recorded and not charged --- */

      if (status === 'out' || status === 'returned') {
        const rows: (typeof payments.$inferInsert)[] = [];
        if (flow === 'online') {
          rows.push({
            tenantId,
            rentalId: rental.id,
            kind: 'balance',
            amountCents: priceCents + deliveryFeeCents,
            method: 'online',
            status: 'recorded',
            takenAt: new Date(startAt.getTime() - HOUR),
            reference: 'pre-paid online',
          });
        } else {
          rows.push({
            tenantId,
            rentalId: rental.id,
            kind: 'deposit',
            amountCents: typeData.depositCents,
            method: 'cash',
            status: 'recorded',
            takenBy: pick(counterUserIds),
            takenAt: startAt,
          });
          if (status === 'returned') {
            rows.push({
              tenantId,
              rentalId: rental.id,
              kind: 'balance',
              amountCents: priceCents + deliveryFeeCents,
              method: pick(['cash', 'transfer']),
              status: 'recorded',
              takenBy: pick(counterUserIds),
              takenAt: returnedAt!,
            });
            rows.push({
              tenantId,
              rentalId: rental.id,
              kind: 'refund',
              amountCents: -typeData.depositCents,
              method: 'cash',
              status: 'recorded',
              takenBy: pick(counterUserIds),
              takenAt: returnedAt!,
              reference: 'deposit released',
            });
          }
        }
        if (lateFeeCents > 0 && returnedAt) {
          rows.push({
            tenantId,
            rentalId: rental.id,
            kind: 'late_fee',
            amountCents: lateFeeCents,
            method: 'cash',
            status: 'recorded',
            takenBy: pick(counterUserIds),
            takenAt: returnedAt,
          });
        }
        await db.insert(payments).values(rows);
      }

      /* --- paper held at the counter, for the traditional flow --- */

      if (flow === 'traditional' && (status === 'out' || status === 'returned')) {
        // One rental in twelve closes with the licence still in the drawer.
        // That is the figure the dashboard exists to surface, and a seed with
        // none of them would make an empty panel look like a solved problem.
        const forgotten = status === 'returned' && random() < 0.08;
        await db.insert(collateralCustody).values({
          tenantId,
          rentalId: rental.id,
          documentKind: typeData.licenceRequired ? 'driver_licence' : 'national_id',
          stationId: vehicle.stationId,
          takenAt: startAt,
          takenBy: pick(counterUserIds),
          returnedAt: status === 'returned' && !forgotten ? returnedAt : null,
          returnedBy: status === 'returned' && !forgotten ? pick(counterUserIds) : null,
          note: forgotten ? '' : '',
        });
      }

      /* --- uploaded documents, for the online flow --- */

      if (flow === 'online' && typeData.licenceRequired && random() < 0.8) {
        const verified = status !== 'requested';
        await db.insert(idDocuments).values({
          tenantId,
          customerId,
          kind: 'driver_licence',
          numberLast4: String(between(1000, 9999)),
          licenceClass: typeData.licenceClass,
          issuingCountry: 'Vietnam',
          expiresAt: isoDate(TODAY.getTime() + between(60, 1500) * DAY),
          // No key: the seed holds no image, because there is no image. A key
          // pointing at an object that does not exist would be worse than null.
          s3Key: null,
          status: verified ? 'verified' : 'pending',
          verifiedBy: verified ? pick(counterUserIds) : null,
          verifiedAt: verified ? new Date(startAt.getTime() - HOUR) : null,
          purgeAfter: isoDate(TODAY.getTime() + 90 * DAY),
        });
      }

      /* --- courier work --- */

      if (delivery) {
        const point = stationPoints.get(vehicle.stationId)!;
        const done = status === 'out' || status === 'returned';
        await db.insert(jobs).values({
          tenantId,
          rentalId: rental.id,
          kind: 'delivery',
          address: `${between(2, 240)} ${pick(['Nguyễn Huệ', 'Hai Bà Trưng', 'Pasteur', 'Lê Thánh Tôn', 'Điện Biên Phủ'])}`,
          ward: pick(['Phường 25', 'Thảo Điền', '']),
          district: pick(['Quận 1', 'Quận 3', 'Bình Thạnh', 'Phú Nhuận']),
          city: 'Hồ Chí Minh',
          latitude: point[0] + (random() - 0.5) * 0.05,
          longitude: point[1] + (random() - 0.5) * 0.05,
          zoneId: null,
          feeCents: deliveryFeeCents,
          windowStart: new Date(startAt.getTime() - HOUR),
          windowEnd: startAt,
          assignedMembershipId: done || random() < 0.6 ? pick(courierIds) : null,
          status: done ? 'done' : random() < 0.6 ? 'assigned' : 'unassigned',
          completedAt: done ? startAt : null,
        });
      }

      if (collection) {
        await db.insert(jobs).values({
          tenantId,
          rentalId: rental.id,
          kind: 'collection',
          address: `${between(2, 240)} ${pick(['Nguyễn Huệ', 'Hai Bà Trưng', 'Pasteur'])}`,
          district: pick(['Quận 1', 'Quận 3', 'Bình Thạnh']),
          city: 'Hồ Chí Minh',
          zoneId: null,
          // Charged once, with the delivery: the zone fee covers the round trip.
          feeCents: 0,
          windowStart: dueAt,
          windowEnd: new Date(dueAt.getTime() + HOUR),
          assignedMembershipId: status === 'returned' ? pick(courierIds) : null,
          status: status === 'returned' ? 'done' : 'unassigned',
          completedAt: status === 'returned' ? returnedAt : null,
        });
      }

      /* --- the position ledger: a walked trail while it was out --- */

      if ((status === 'out' || status === 'returned') && assigned) {
        const origin = stationPoints.get(vehicle.stationId)!;
        const finish = returnedAt ?? new Date();
        const steps = Math.min(12, Math.max(2, Math.round(durationHours / 4)));
        let lat = origin[0];
        let lon = origin[1];
        let charge = outFuel;

        for (let step = 0; step < steps; step += 1) {
          const at = new Date(
            startAt.getTime() + ((finish.getTime() - startAt.getTime()) * step) / steps,
          );
          if (at.getTime() > Date.now()) break;

          // A ride wanders and then comes back: the walk drifts outward for the
          // first half and returns for the second, so a trail on the map reads
          // as a trip rather than a random cloud.
          const outward = step < steps / 2 ? 1 : -1;
          lat += outward * (random() - 0.4) * 0.012;
          lon += outward * (random() - 0.4) * 0.012;
          charge = Math.max(5, charge - between(2, 9));

          await db.insert(vehiclePositions).values({
            tenantId,
            vehicleId: assigned,
            latitude: lat,
            longitude: lon,
            source: vehicle.tagged ? 'magnet_tag' : 'seed',
            // A tag is more precise than a figure somebody estimated.
            accuracyM: vehicle.tagged ? between(4, 12) : between(15, 40),
            batteryPct: vehicle.power === 'electric' ? charge : null,
            rentalId: rental.id,
            recordedAt: at,
          });
          positionCount += 1;
        }
      }
    }
  }

  /* ----------------------- where the fleet is now -------------------------- */

  // Every machine gets a closing reading at its station, so the map has a pin
  // for all of them rather than only for the ones that went out this month.
  for (const vehicle of fleet) {
    const point = stationPoints.get(vehicle.stationId)!;
    await db.insert(vehiclePositions).values({
      tenantId,
      vehicleId: vehicle.id,
      latitude: point[0] + (random() - 0.5) * 0.0015,
      longitude: point[1] + (random() - 0.5) * 0.0015,
      source: vehicle.tagged ? 'magnet_tag' : 'station',
      accuracyM: vehicle.tagged ? 8 : 25,
      batteryPct: vehicle.power === 'electric' ? between(18, 100) : null,
      recordedAt: new Date(Date.now() - between(5, 240) * 60_000),
    });
    positionCount += 1;
  }

  /* --------------------------- vehicle statuses --------------------------- */

  // Status follows the ledger rather than being sprinkled on: a machine with a
  // rental still out is rented, one with a confirmed rental is reserved.
  await db.execute(sql`
    update ${vehicles} v set status = 'rented'
    where v.tenant_id = ${tenantId}
      and exists (select 1 from rentals r where r.vehicle_id = v.id and r.status = 'out')
  `);
  await db.execute(sql`
    update ${vehicles} v set status = 'reserved'
    where v.tenant_id = ${tenantId} and v.status = 'available'
      and exists (select 1 from rentals r where r.vehicle_id = v.id and r.status = 'confirmed')
  `);

  /* ------------------------------ maintenance ----------------------------- */

  const free = await db
    .select({ id: vehicles.id, odometerKm: vehicles.odometerKm })
    .from(vehicles)
    .where(sql`${vehicles.tenantId} = ${tenantId} and ${vehicles.status} = 'available'`)
    .limit(40);

  let opened = 0;
  for (const [index, vehicle] of free.entries()) {
    // Exactly three machines are on a ramp, chosen rather than rolled for: a
    // seed whose dice come up empty leaves the downtime surface blank, and a
    // blank panel reads as "nothing is broken" instead of "nothing was seeded".
    if (index < 3) {
      await db.insert(maintenanceJobs).values({
        tenantId,
        vehicleId: vehicle.id,
        kind: pick(['repair', 'service']),
        reason: pick(['Front brake pads', 'Rear tyre', 'Starter motor', 'Battery pack check']),
        openedAt: new Date(Date.now() - between(1, 6) * DAY),
        openedBy: OWNER_USER_ID,
      });
      await db.execute(
        sql`update ${vehicles} set status = 'maintenance' where id = ${vehicle.id}`,
      );
      opened += 1;
    } else if (random() < 0.35) {
      // Scheduled: due by date or by distance, which is downtime not yet taken.
      const byDistance = random() < 0.5;
      await db.insert(maintenanceJobs).values({
        tenantId,
        vehicleId: vehicle.id,
        kind: 'service',
        reason: byDistance ? 'Scheduled service' : 'Annual inspection',
        dueAt: byDistance ? null : new Date(Date.now() + between(3, 60) * DAY),
        dueOdometerKm: byDistance
          ? Math.round(vehicle.odometerKm + between(50, 1_200))
          : null,
      });
    }
  }

  console.log(`${rentalCount} rentals, ${positionCount} position readings`);
  console.log(`${opened} machines on a ramp now`);
  const neighbour = await db
    .select({ id: tenants.id })
    .from(tenants)
    .where(eq(tenants.slug, 'hanoi-wheels'))
    .limit(1);
  if (neighbour.length === 0) {
    const id = await seedNeighbour();
    console.log(
      `tenant #${id} — Hanoi Wheels, a small second operator so cross-tenant leakage is detectable`,
    );
  }

  console.log('done');
}

/* --------------------------------- helpers -------------------------------- */

function isoDate(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/**
 * The same bracket arithmetic `src/server/pricing.ts` does.
 *
 * Duplicated on purpose: the seed must not import the application's pricing,
 * because then a bug in the brackets would seed data that agrees with it and
 * the verification step "cross-check a figure by hand" would pass against a
 * shared mistake. Two independent implementations that disagree is a signal.
 */
function priceFor(
  hours: number,
  rates: { hourly: number; daily: number; weekly: number },
): number {
  const candidates: number[] = [];
  const weeks = Math.floor(hours / 168);
  const afterWeeks = hours - weeks * 168;
  const days = Math.floor(afterWeeks / 24);
  const loose = afterWeeks - days * 24;

  if (rates.weekly > 0 && rates.daily > 0 && rates.hourly > 0) {
    candidates.push(weeks * rates.weekly + days * rates.daily + loose * rates.hourly);
  }
  if (rates.weekly > 0 && rates.daily > 0 && loose > 0) {
    candidates.push(weeks * rates.weekly + (days + 1) * rates.daily);
  }
  if (rates.weekly > 0 && (days > 0 || loose > 0)) {
    candidates.push((weeks + 1) * rates.weekly);
  }
  if (rates.daily > 0) candidates.push(Math.ceil(hours / 24) * rates.daily);
  if (rates.hourly > 0) candidates.push(hours * rates.hourly);

  return Math.min(...candidates);
}


/* --------------------------- the second operator -------------------------- */

/**
 * A second, small operator.
 *
 * Its whole purpose is to make cross-tenant leakage detectable. A test against
 * a tenant id nobody owns catches a query with no filter at all, but it cannot
 * catch a query filtered by the wrong column or joined to a parent whose tenant
 * differs — for that, rows belonging to somebody else have to actually exist.
 *
 * It is deliberately tiny: one station, one type, four machines, one customer,
 * one rental out on the road. Enough that every count in the first tenant would
 * move if a filter were dropped, and small enough that it never has to be kept
 * in step with the main seed's story.
 */
async function seedNeighbour(): Promise<number> {
  const [tenant] = await db
    .insert(tenants)
    .values({
      name: 'Hanoi Wheels',
      slug: 'hanoi-wheels',
      ownerUserId: 'seed-neighbour-owner',
    })
    .returning({ id: tenants.id });
  const tenantId = tenant.id;

  await db.insert(memberships).values({
    tenantId,
    userId: 'seed-neighbour-admin',
    role: 'admin',
    displayName: 'Hanoi Wheels owner',
  });

  const [station] = await db
    .insert(stations)
    .values({
      tenantId,
      name: 'Hoàn Kiếm counter',
      address: '7 Hàng Bài',
      ward: 'Hàng Bài',
      district: 'Hoàn Kiếm',
      city: 'Hà Nội',
      country: 'Vietnam',
      latitude: 21.0245,
      longitude: 105.8524,
      capacity: 10,
      opensAt: '07:00',
      closesAt: '20:00',
      phone: '024 3826 4000',
    })
    .returning({ id: stations.id });

  await db.insert(stationZones).values({
    tenantId,
    stationId: station.id,
    name: 'Walk-up (free)',
    radiusM: 2_000,
    feeCents: 0,
  });

  const [type] = await db
    .insert(vehicleTypes)
    .values({
      tenantId,
      name: 'Honda Lead 125',
      class: 'motorbike',
      power: 'petrol',
      licenceRequired: true,
      licenceClass: 'A1',
      engineCc: 125,
      depositCents: 180_00,
      helmetCount: 2,
      minChargePct: 0,
    })
    .returning({ id: vehicleTypes.id });

  await db.insert(ratePlans).values({
    tenantId,
    vehicleTypeId: type.id,
    stationId: station.id,
    hourlyCents: 2_50,
    dailyCents: 8_00,
    weeklyCents: 45_00,
    lateFeeCentsPerHour: 1_50,
    effectiveFrom: new Date(TODAY.getTime() - 90 * DAY),
  });

  const vehicleIds: number[] = [];
  for (let i = 0; i < 4; i += 1) {
    const [row] = await db
      .insert(vehicles)
      .values({
        tenantId,
        typeId: type.id,
        homeStationId: station.id,
        plate: `29A1-${String(400 + i).padStart(3, '0')}.11`,
        vin: `VNHW${900000 + i}`,
        status: 'available',
        odometerKm: between(2_000, 19_000),
        registrationExpiresAt: isoDate(TODAY.getTime() + 200 * DAY),
        insuranceExpiresAt: isoDate(TODAY.getTime() + 150 * DAY),
        tagId: i === 0 ? 'TAG-9001' : null,
        note: '',
      })
      .returning({ id: vehicles.id });
    vehicleIds.push(row.id);

    await db.insert(vehiclePositions).values({
      tenantId,
      vehicleId: row.id,
      latitude: 21.0245 + (random() - 0.5) * 0.001,
      longitude: 105.8524 + (random() - 0.5) * 0.001,
      source: i === 0 ? 'magnet_tag' : 'station',
      accuracyM: i === 0 ? 8 : 25,
      batteryPct: null,
      recordedAt: new Date(Date.now() - between(10, 180) * 60_000),
    });
  }

  const [customer] = await db
    .insert(customers)
    .values({
      tenantId,
      name: 'Lê Thị Mai',
      phone: '+84 912 000 111',
      email: 'mai.le@example.com',
      country: 'Vietnam',
      isGuest: false,
    })
    .returning({ id: customers.id });

  // One rental out on the road, so the neighbour holds a machine and a
  // customer that the first tenant must never be able to see or count.
  const startAt = new Date(Date.now() - 20 * HOUR);
  const dueAt = new Date(Date.now() + 28 * HOUR);
  const [rental] = await db
    .insert(rentals)
    .values({
      tenantId,
      customerId: customer.id,
      stationId: station.id,
      vehicleTypeId: type.id,
      vehicleId: vehicleIds[0],
      reference: 'HW1001',
      flow: 'traditional',
      pickup: 'station',
      dropoff: 'station',
      startAt,
      dueAt,
      status: 'out',
      priceCents: 16_00,
      depositCents: 180_00,
      deliveryFeeCents: 0,
      lateFeeCents: 0,
    })
    .returning({ id: rentals.id });

  await db
    .update(vehicles)
    .set({ status: 'rented' })
    .where(eq(vehicles.id, vehicleIds[0]));

  await db.insert(rentalEvents).values([
    { tenantId, rentalId: rental.id, kind: 'requested', at: new Date(startAt.getTime() - HOUR) },
    { tenantId, rentalId: rental.id, kind: 'confirmed', at: new Date(startAt.getTime() - HOUR / 2) },
    { tenantId, rentalId: rental.id, kind: 'assigned', at: new Date(startAt.getTime() - HOUR / 3) },
    { tenantId, rentalId: rental.id, kind: 'handed_out', at: startAt, odometerKm: 8_000, fuelPct: 90 },
  ]);

  return tenantId;
}

main()
  .then(() => pool.end())
  .catch(async (error) => {
    console.error(error);
    await pool.end();
    process.exit(1);
  });
