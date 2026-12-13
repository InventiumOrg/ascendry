/**
 * Ascendry schema — a scooter and e-bike rental fleet.
 *
 * Two rules govern this file, both carried from Inventium because they are what
 * made that schema trustworthy:
 *
 * 1. **A vehicle's location is never stored as a mutable column.** It is the
 *    latest row of the append-only `vehicle_positions` ledger, and every row
 *    names its `source`. A pin on the map therefore leads back to the row that
 *    put it there, "where was this scooter on Tuesday" is a query rather than a
 *    recollection, and a magnet tag reporting for real becomes one more source
 *    value rather than a new way to write state.
 *
 * 2. **A rental's state is the fold of its event ledger.** `rental_events` is
 *    append-only; `rentals.status` is a denormalised read of it written in the
 *    same transaction. Who handed a scooter out, with how much fuel, and when,
 *    is a row.
 *
 * And one rule about money: amounts are integers in **whole US cents**, so
 * $1.14 is `114`. See `src/lib/currency.ts` — đồng is a conversion for display
 * and is never stored.
 *
 * `tenant_id` is on every table and is denormalised onto children — a
 * `station_zones` row could reach its tenant through `stations` — because a
 * filter you have to join for is a filter somebody eventually forgets, and the
 * cost of forgetting here is one rental business reading another's fleet.
 *
 * Statuses and kinds are `text` with the permitted values in a comment rather
 * than Postgres enums, as in Inventium: adding a value to an enum is a
 * migration that locks the table, and these lists are still moving.
 */

import { relations, sql } from 'drizzle-orm';
import {
  boolean,
  date,
  doublePrecision,
  index,
  integer,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

/* ------------------------------------------------------------------------- *
 * Tenancy
 * ------------------------------------------------------------------------- */

/**
 * One rental business. Everything else in this file belongs to exactly one.
 *
 * Created when an operator registers; the person who registered owns it and is
 * its first admin.
 */
export const tenants = pgTable(
  'tenants',
  {
    id: serial('id').primaryKey(),
    name: text('name').notNull(),
    /**
     * The operator's storefront path: `/s/<slug>`.
     *
     * A public booking flow has to name whose fleet it is showing, and a
     * numeric id in a URL a tourist is sent by message is both ugly and an
     * invitation to try the next number along. The slug is the one piece of
     * tenant identity that is deliberately public.
     */
    slug: text('slug').notNull(),
    /** Clerk user id of the owner. The first admin, and never removable. */
    ownerUserId: text('owner_user_id').notNull(),
    /**
     * The Clerk organization this tenant is, when it has one.
     *
     * Nullable, and that is load-bearing rather than lazy: the seeded tenants'
     * members are invented user ids (`seed-owner`, `staff-*`) that exist in no
     * Clerk instance, so a seeded tenant can never have a real organization.
     * `principalFor` therefore keeps a path that does not need this column.
     *
     * The organization is identity and billing. It is never what a query
     * scopes by — that is `tenant_id`, an integer this row owns.
     */
    clerkOrgId: text('clerk_org_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('tenants_slug_idx').on(t.slug),
    // Unique where present. Postgres allows many NULLs in a unique index, which
    // is exactly the behaviour wanted: one organization maps to one tenant, and
    // any number of tenants have no organization at all.
    uniqueIndex('tenants_clerk_org_idx').on(t.clerkOrgId),
  ],
);

/**
 * A person's place in a tenant: which tenant, and which single role.
 *
 * One row per person per tenant. One role each, so there is no precedence to
 * work out when two roles disagree about the same screen — a station admin is
 * not also a courier.
 *
 * Clerk's `publicMetadata` carries a copy of the role for the browser to hide
 * what it should not offer, but this table is what the queries scope by. A role
 * that only existed in Clerk would be a permission the database cannot check.
 */
export const memberships = pgTable(
  'memberships',
  {
    id: serial('id').primaryKey(),
    tenantId: integer('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    /** Clerk user id. Text, because Clerk's ids are not integers. */
    userId: text('user_id').notNull(),
    /** 'admin' | 'station_admin' | 'station_member' | 'courier' | 'partner' */
    role: text('role').notNull(),
    /** How this person is addressed on a jobs board or an audit line. */
    displayName: text('display_name').notNull().default(''),
    /**
     * The Clerk organization membership this row mirrors, when it has one.
     *
     * Kept so a webhook can find its row by the id Clerk sent rather than by
     * reconstructing the `(organization, user)` pair. Clerk delivers at least
     * once and out of order, so handling has to be idempotent on something
     * stable, and this is it.
     */
    clerkOrgMembershipId: text('clerk_org_membership_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('memberships_tenant_user_idx').on(t.tenantId, t.userId),
    index('memberships_user_idx').on(t.userId),
    uniqueIndex('memberships_clerk_org_membership_idx').on(t.clerkOrgMembershipId),
  ],
);

/**
 * Which stations a person works. Station and courier roles have rows here.
 *
 * A separate table and not a column on `memberships`, because a station admin
 * can be assigned more than one station and a column could hold one.
 */
export const membershipStations = pgTable(
  'membership_stations',
  {
    membershipId: integer('membership_id')
      .notNull()
      .references(() => memberships.id, { onDelete: 'cascade' }),
    stationId: integer('station_id')
      .notNull()
      .references(() => stations.id, { onDelete: 'cascade' }),
  },
  (t) => [
    primaryKey({ columns: [t.membershipId, t.stationId] }),
    index('membership_stations_station_idx').on(t.stationId),
  ],
);

/** Which partner account a `partner` membership speaks for. Only that role has rows. */
export const membershipPartners = pgTable(
  'membership_partners',
  {
    membershipId: integer('membership_id')
      .notNull()
      .references(() => memberships.id, { onDelete: 'cascade' }),
    partnerId: integer('partner_id')
      .notNull()
      .references(() => partners.id, { onDelete: 'cascade' }),
  },
  (t) => [
    primaryKey({ columns: [t.membershipId, t.partnerId] }),
    index('membership_partners_partner_idx').on(t.partnerId),
  ],
);

/* ------------------------------------------------------------------------- *
 * Stations and their delivery zones
 * ------------------------------------------------------------------------- */

export const stations = pgTable(
  'stations',
  {
    id: serial('id').primaryKey(),
    tenantId: integer('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    address: text('address').notNull().default(''),
    ward: text('ward').notNull().default(''),
    district: text('district').notNull().default(''),
    city: text('city').notNull().default(''),
    country: text('country').notNull().default(''),
    /**
     * Decimal degrees, WGS 84. Null when nobody has recorded them, which is the
     * normal state: the map then falls back to the ward or district centre and
     * says so on the pin, rather than deriving a pair from the street address.
     */
    latitude: doublePrecision('latitude'),
    longitude: doublePrecision('longitude'),
    /** Parking slots. What the yard physically holds, not what is rentable. */
    capacity: integer('capacity').notNull().default(0),
    /** Local clock, 'HH:MM'. A rental outside these hours needs a human. */
    opensAt: text('opens_at').notNull().default('07:00'),
    closesAt: text('closes_at').notNull().default('19:00'),
    phone: text('phone').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('stations_tenant_idx').on(t.tenantId)],
);

/**
 * How far a station will deliver, and what it charges to.
 *
 * The near zone is a row with `fee_cents = 0` — "free if it is close" is a
 * priced zone whose price is nothing, not a branch in the code. Zones are
 * ordered by `radius_m` and the first one containing the address wins; a `wards`
 * list is the alternative for a station whose catchment is not a circle, used
 * when `radius_m` is null.
 */
export const stationZones = pgTable(
  'station_zones',
  {
    id: serial('id').primaryKey(),
    tenantId: integer('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    stationId: integer('station_id')
      .notNull()
      .references(() => stations.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    /** Metres from the station. Null when the zone is named wards instead. */
    radiusM: integer('radius_m'),
    /** Named wards this zone covers, when a radius will not do. */
    wards: text('wards').array(),
    feeCents: integer('fee_cents').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('station_zones_station_idx').on(t.stationId, t.radiusM)],
);

/* ------------------------------------------------------------------------- *
 * The fleet
 * ------------------------------------------------------------------------- */

/**
 * A kind of machine, and the rules that follow from it.
 *
 * `power` decides which condition reading matters: a petrol scooter is handed
 * out with a fuel level, an electric one with a state of charge, and
 * `min_charge_pct` is the line below which an electric vehicle is not rentable
 * at all — a bike at 8% is not availability, it is a complaint waiting.
 */
export const vehicleTypes = pgTable(
  'vehicle_types',
  {
    id: serial('id').primaryKey(),
    tenantId: integer('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    /** 'motorbike' | 'escooter' | 'ebike' */
    class: text('class').notNull(),
    /** 'petrol' | 'electric' */
    power: text('power').notNull(),
    /** Whether a rider must show a driving licence. Petrol scooters: always. */
    licenceRequired: boolean('licence_required').notNull().default(true),
    /** The lowest Vietnamese licence class that may legally ride it, e.g. 'A1'. */
    licenceClass: text('licence_class').notNull().default(''),
    /** Engine displacement in cc. Null for electric. Drives the licence class. */
    engineCc: integer('engine_cc'),
    /** Refundable, in whole US cents. */
    depositCents: integer('deposit_cents').notNull().default(0),
    helmetCount: integer('helmet_count').notNull().default(1),
    /** Electric only: the charge below which this type is not rentable. */
    minChargePct: integer('min_charge_pct').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('vehicle_types_tenant_idx').on(t.tenantId)],
);

/**
 * One machine.
 *
 * `status` is the operational answer and is written by the transactions that
 * earn it — confirming a rental reserves, hand-out rents, return frees,
 * opening a maintenance job takes it out of play. It is never typed directly on
 * a form, because a status somebody typed disagrees with the ledger by lunchtime.
 *
 * `tag_id` is the magnet tag's identifier, and it is how an ingest report finds
 * its vehicle. Null until a tag is fitted, which is every vehicle today.
 */
export const vehicles = pgTable(
  'vehicles',
  {
    id: serial('id').primaryKey(),
    tenantId: integer('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    typeId: integer('type_id')
      .notNull()
      .references(() => vehicleTypes.id, { onDelete: 'restrict' }),
    /** Where it lives when idle, and whose fleet it counts in. */
    homeStationId: integer('home_station_id')
      .notNull()
      .references(() => stations.id, { onDelete: 'restrict' }),
    /**
     * Registration plate, or null for a machine that carries none — a low-power
     * e-bike needs no registration in Vietnam.
     *
     * Null and not an empty string, because the unique index below treats two
     * empty strings as the same plate and would refuse the second plateless
     * bike in the fleet. Postgres allows many nulls in a unique index, which is
     * exactly the distinction wanted: "no plate" is not a plate they share.
     */
    plate: text('plate'),
    vin: text('vin').notNull().default(''),
    /** 'available' | 'reserved' | 'rented' | 'in_transit' | 'maintenance' | 'retired' */
    status: text('status').notNull().default('available'),
    odometerKm: doublePrecision('odometer_km').notNull().default(0),
    /** Calendar days, not instants: papers lapse at the end of a date. */
    registrationExpiresAt: date('registration_expires_at', { mode: 'string' }),
    insuranceExpiresAt: date('insurance_expires_at', { mode: 'string' }),
    /** Magnet tag identifier; the ingest endpoint resolves this to a vehicle. */
    tagId: text('tag_id'),
    note: text('note').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    retiredAt: timestamp('retired_at', { withTimezone: true }),
  },
  (t) => [
    index('vehicles_tenant_station_idx').on(t.tenantId, t.homeStationId),
    index('vehicles_status_idx').on(t.tenantId, t.status),
    uniqueIndex('vehicles_tenant_plate_idx').on(t.tenantId, t.plate),
    uniqueIndex('vehicles_tag_idx').on(t.tagId),
  ],
);

/**
 * The position ledger. Nothing else records where a vehicle is.
 *
 * `source` is not decoration. A seeded point, a tag's reading and a staff
 * member's note are three different kinds of claim, and every surface that
 * draws a pin prints which one it is drawing and how old it is. Treating them
 * alike would be the one lie this product cannot afford.
 */
export const vehiclePositions = pgTable(
  'vehicle_positions',
  {
    id: serial('id').primaryKey(),
    tenantId: integer('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    vehicleId: integer('vehicle_id')
      .notNull()
      .references(() => vehicles.id, { onDelete: 'cascade' }),
    latitude: doublePrecision('latitude').notNull(),
    longitude: doublePrecision('longitude').notNull(),
    /** 'seed' | 'magnet_tag' | 'staff' | 'station' */
    source: text('source').notNull(),
    /** Metres of claimed accuracy. Null when the source does not say. */
    accuracyM: doublePrecision('accuracy_m'),
    /** Electric only, as reported alongside the position. */
    batteryPct: integer('battery_pct'),
    /** The rental this reading happened during, when there was one. */
    rentalId: integer('rental_id'),
    recordedAt: timestamp('recorded_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('vehicle_positions_vehicle_time_idx').on(t.vehicleId, t.recordedAt),
    index('vehicle_positions_tenant_time_idx').on(t.tenantId, t.recordedAt),
  ],
);

/**
 * Work that takes a vehicle out of play, planned or happening.
 *
 * An open job (`closed_at` null) is downtime now; a `due_at` or
 * `due_odometer_km` in the future is downtime that has not happened yet, which
 * is what the planning surface is for.
 */
export const maintenanceJobs = pgTable(
  'maintenance_jobs',
  {
    id: serial('id').primaryKey(),
    tenantId: integer('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    vehicleId: integer('vehicle_id')
      .notNull()
      .references(() => vehicles.id, { onDelete: 'cascade' }),
    /** 'service' | 'repair' | 'inspection' */
    kind: text('kind').notNull().default('service'),
    reason: text('reason').notNull().default(''),
    /** Planned: when, or at what distance, this falls due. */
    dueAt: timestamp('due_at', { withTimezone: true }),
    dueOdometerKm: doublePrecision('due_odometer_km'),
    openedAt: timestamp('opened_at', { withTimezone: true }),
    openedBy: text('opened_by'),
    closedAt: timestamp('closed_at', { withTimezone: true }),
    closedBy: text('closed_by'),
    costCents: integer('cost_cents').notNull().default(0),
    note: text('note').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('maintenance_vehicle_idx').on(t.vehicleId, t.openedAt),
    index('maintenance_open_idx').on(t.tenantId, t.closedAt),
  ],
);

/* ------------------------------------------------------------------------- *
 * Partners — hotels and homestays that place rentals for their guests
 * ------------------------------------------------------------------------- */

export const partners = pgTable(
  'partners',
  {
    id: serial('id').primaryKey(),
    tenantId: integer('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    /** 'hotel' | 'homestay' */
    kind: text('kind').notNull().default('hotel'),
    contactName: text('contact_name').notNull().default(''),
    phone: text('phone').notNull().default(''),
    email: text('email').notNull().default(''),
    address: text('address').notNull().default(''),
    /** Commission in basis points, so 12.5% is 1250. Integers, like the money. */
    commissionBps: integer('commission_bps').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('partners_tenant_idx').on(t.tenantId)],
);

/** Which stations a partner may draw availability from. */
export const partnerStations = pgTable(
  'partner_stations',
  {
    partnerId: integer('partner_id')
      .notNull()
      .references(() => partners.id, { onDelete: 'cascade' }),
    stationId: integer('station_id')
      .notNull()
      .references(() => stations.id, { onDelete: 'cascade' }),
  },
  (t) => [
    primaryKey({ columns: [t.partnerId, t.stationId] }),
    index('partner_stations_station_idx').on(t.stationId),
  ],
);

/* ------------------------------------------------------------------------- *
 * Customers and their documents
 * ------------------------------------------------------------------------- */

/**
 * Whoever is renting. A guest row has no Clerk account behind it.
 *
 * `is_guest` is kept as its own column rather than inferred from a null
 * `clerk_user_id`, because a guest who later claims their booking into an
 * account stops being a guest and the distinction still has to be readable in
 * the history of the rentals they made before that.
 */
export const customers = pgTable(
  'customers',
  {
    id: serial('id').primaryKey(),
    tenantId: integer('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    phone: text('phone').notNull().default(''),
    email: text('email').notNull().default(''),
    /** Nationality, as it affects which licence is accepted. */
    country: text('country').notNull().default(''),
    isGuest: boolean('is_guest').notNull().default(true),
    clerkUserId: text('clerk_user_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('customers_tenant_phone_idx').on(t.tenantId, t.phone),
    index('customers_clerk_idx').on(t.clerkUserId),
  ],
);

/**
 * An identity document, as verified for the online flow.
 *
 * **The image and the full number are not here.** `s3_key` points at an
 * encrypted object; `number_last4` is all this table keeps of the number, so a
 * report, a join or a stray `select *` cannot spill an identity. `purge_after`
 * is the date the object is deleted, and the bucket's lifecycle rule enforces
 * it independently of this application — a retention promise that only the app
 * keeps is a promise one forgotten branch breaks.
 *
 * The traditional flow does not create rows here: it holds paper, which is
 * `collateral_custody`.
 */
export const idDocuments = pgTable(
  'id_documents',
  {
    id: serial('id').primaryKey(),
    tenantId: integer('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    customerId: integer('customer_id')
      .notNull()
      .references(() => customers.id, { onDelete: 'cascade' }),
    /** 'national_id' | 'driver_licence' | 'passport' */
    kind: text('kind').notNull(),
    /** The last four characters only. Never the whole number. */
    numberLast4: text('number_last4').notNull().default(''),
    /** For a licence: which class it grants, e.g. 'A1'. */
    licenceClass: text('licence_class').notNull().default(''),
    issuingCountry: text('issuing_country').notNull().default(''),
    expiresAt: date('expires_at', { mode: 'string' }),
    /** Key of the encrypted object. Null once purged, which is the end state. */
    s3Key: text('s3_key'),
    /** 'pending' | 'verified' | 'rejected' | 'purged' */
    status: text('status').notNull().default('pending'),
    verifiedBy: text('verified_by'),
    verifiedAt: timestamp('verified_at', { withTimezone: true }),
    rejectedReason: text('rejected_reason').notNull().default(''),
    /** The day the image is deleted. The bucket enforces this too. */
    purgeAfter: date('purge_after', { mode: 'string' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('id_documents_customer_idx').on(t.customerId, t.kind),
    index('id_documents_purge_idx').on(t.purgeAfter),
  ],
);

/**
 * Custody of a *physical* document, for the traditional flow.
 *
 * Append-only, and a row with a null `returned_at` is somebody's ID card in a
 * drawer. That is a figure the dashboard has to surface: a rental closed with a
 * licence still held is the failure this table exists to make visible.
 */
export const collateralCustody = pgTable(
  'collateral_custody',
  {
    id: serial('id').primaryKey(),
    tenantId: integer('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    rentalId: integer('rental_id')
      .notNull()
      .references(() => rentals.id, { onDelete: 'cascade' }),
    /** 'national_id' | 'driver_licence' | 'passport' */
    documentKind: text('document_kind').notNull(),
    /** Where the paper physically is. */
    stationId: integer('station_id')
      .notNull()
      .references(() => stations.id, { onDelete: 'restrict' }),
    takenAt: timestamp('taken_at', { withTimezone: true }).notNull().defaultNow(),
    takenBy: text('taken_by').notNull(),
    returnedAt: timestamp('returned_at', { withTimezone: true }),
    returnedBy: text('returned_by'),
    note: text('note').notNull().default(''),
  },
  (t) => [
    index('collateral_rental_idx').on(t.rentalId),
    index('collateral_outstanding_idx').on(t.tenantId, t.returnedAt),
  ],
);

/* ------------------------------------------------------------------------- *
 * Pricing
 * ------------------------------------------------------------------------- */

/**
 * What a type costs to rent, optionally at one station.
 *
 * All figures in whole US cents. A row with a null `station_id` is the tenant's
 * default for that type; a row naming a station overrides it. `effective_from`
 * means a past rental keeps the price it was quoted — repricing tomorrow must
 * not rewrite what someone paid last week.
 */
export const ratePlans = pgTable(
  'rate_plans',
  {
    id: serial('id').primaryKey(),
    tenantId: integer('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    vehicleTypeId: integer('vehicle_type_id')
      .notNull()
      .references(() => vehicleTypes.id, { onDelete: 'cascade' }),
    /** Null means "every station in this tenant". */
    stationId: integer('station_id').references(() => stations.id, {
      onDelete: 'cascade',
    }),
    hourlyCents: integer('hourly_cents').notNull().default(0),
    dailyCents: integer('daily_cents').notNull().default(0),
    weeklyCents: integer('weekly_cents').notNull().default(0),
    lateFeeCentsPerHour: integer('late_fee_cents_per_hour').notNull().default(0),
    effectiveFrom: timestamp('effective_from', { withTimezone: true })
      .notNull()
      .defaultNow(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('rate_plans_lookup_idx').on(t.tenantId, t.vehicleTypeId, t.effectiveFrom),
  ],
);

/* ------------------------------------------------------------------------- *
 * Rentals
 * ------------------------------------------------------------------------- */

/**
 * One rental, from request to return.
 *
 * `vehicle_id` is null until confirmation: a request is for a *type* at a
 * station, and pinning a particular machine at request time would hold the
 * newest scooter in the yard hostage to somebody who never turns up.
 *
 * `status` is derived from `rental_events` and written in the same transaction
 * as the event that moved it. The permitted values are
 * 'requested' | 'confirmed' | 'declined' | 'out' | 'returned' | 'cancelled' |
 * 'no_show'.
 *
 * `flow` is the difference between the two ways this trade works:
 * 'online' pre-pays and verifies documents from uploads, 'traditional' pays on
 * collection and leaves paper at the counter. A rental has to remember which,
 * because what must be true before the vehicle leaves differs.
 *
 * Addresses live on `jobs`, not here. A delivery is a job from the moment the
 * booking is made, and one home for the address beats two that can disagree.
 */
export const rentals = pgTable(
  'rentals',
  {
    id: serial('id').primaryKey(),
    tenantId: integer('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    /**
     * The code a guest quotes, and the whole of the URL `/r/<reference>`.
     *
     * Unique across every tenant, not just within one, so that link needs no
     * operator in it — the person following it has a six-character code from a
     * confirmation message and nothing else. Six characters of a 29-symbol
     * alphabet is 594 million, and `newReference` retries on the unique index
     * rather than trusting the odds.
     */
    reference: text('reference').notNull(),
    customerId: integer('customer_id')
      .notNull()
      .references(() => customers.id, { onDelete: 'restrict' }),
    stationId: integer('station_id')
      .notNull()
      .references(() => stations.id, { onDelete: 'restrict' }),
    vehicleTypeId: integer('vehicle_type_id')
      .notNull()
      .references(() => vehicleTypes.id, { onDelete: 'restrict' }),
    /** Assigned at confirmation, not at request. */
    vehicleId: integer('vehicle_id').references(() => vehicles.id, {
      onDelete: 'restrict',
    }),
    /** 'online' | 'traditional' */
    flow: text('flow').notNull(),
    /** 'station' | 'delivery' */
    pickup: text('pickup').notNull().default('station'),
    /** 'station' | 'collection' */
    dropoff: text('dropoff').notNull().default('station'),
    status: text('status').notNull().default('requested'),
    startAt: timestamp('start_at', { withTimezone: true }).notNull(),
    dueAt: timestamp('due_at', { withTimezone: true }).notNull(),
    returnedAt: timestamp('returned_at', { withTimezone: true }),
    /** Quoted at confirmation, in whole US cents, and not re-derived after. */
    priceCents: integer('price_cents').notNull().default(0),
    depositCents: integer('deposit_cents').notNull().default(0),
    deliveryFeeCents: integer('delivery_fee_cents').notNull().default(0),
    /** Earned at return, from the hours past `due_at` and the plan's rate. */
    lateFeeCents: integer('late_fee_cents').notNull().default(0),
    /** Set when a partner placed this rental for their guest. */
    partnerId: integer('partner_id').references(() => partners.id, {
      onDelete: 'set null',
    }),
    /** Staff member who entered it, when it was not the customer themselves. */
    createdByUserId: text('created_by_user_id'),
    note: text('note').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('rentals_reference_idx').on(t.reference),
    index('rentals_station_window_idx').on(t.stationId, t.startAt, t.dueAt),
    index('rentals_vehicle_window_idx').on(t.vehicleId, t.startAt, t.dueAt),
    index('rentals_status_idx').on(t.tenantId, t.status),
    index('rentals_partner_idx').on(t.partnerId),
  ],
);

/**
 * The rental ledger. Nothing else explains how a rental reached its status.
 *
 * Condition readings live here and not on the vehicle, because "three quarters
 * of a tank" is a fact about a moment in a rental, not a property of a machine.
 * Fuel at hand-out and fuel at return are two rows, and the difference between
 * them is a question somebody will eventually ask.
 */
export const rentalEvents = pgTable(
  'rental_events',
  {
    id: serial('id').primaryKey(),
    tenantId: integer('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    rentalId: integer('rental_id')
      .notNull()
      .references(() => rentals.id, { onDelete: 'cascade' }),
    /**
     * 'requested' | 'confirmed' | 'declined' | 'assigned' | 'handed_out' |
     * 'extended' | 'returned' | 'cancelled' | 'no_show' | 'damaged'
     */
    kind: text('kind').notNull(),
    /** Clerk user id of whoever did it. Null when the customer did it online. */
    actorUserId: text('actor_user_id'),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
    note: text('note').notNull().default(''),
    odometerKm: doublePrecision('odometer_km'),
    /** Petrol vehicles. */
    fuelPct: integer('fuel_pct'),
    /** Electric vehicles. */
    chargePct: integer('charge_pct'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('rental_events_rental_idx').on(t.rentalId, t.at)],
);

/**
 * What was owed and what was received.
 *
 * Record-only today: `method` 'cash' | 'card' | 'transfer' is money a human
 * took, and 'online' is the seam a processor writes through when
 * `renter-online-payments` is switched on. Nothing in this table charges
 * anybody — operator subscriptions are Clerk Billing's business, not this
 * table's.
 */
export const payments = pgTable(
  'payments',
  {
    id: serial('id').primaryKey(),
    tenantId: integer('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    rentalId: integer('rental_id')
      .notNull()
      .references(() => rentals.id, { onDelete: 'cascade' }),
    /** 'deposit' | 'balance' | 'refund' | 'late_fee' */
    kind: text('kind').notNull(),
    /**
     * Whole US cents, signed: positive for money in, negative for a refund or a
     * released deposit. Summing the column gives what the rental actually took.
     */
    amountCents: integer('amount_cents').notNull(),
    /** 'cash' | 'card' | 'transfer' | 'online' */
    method: text('method').notNull().default('cash'),
    /** 'recorded' | 'pending' | 'failed' */
    status: text('status').notNull().default('recorded'),
    takenBy: text('taken_by'),
    takenAt: timestamp('taken_at', { withTimezone: true }).notNull().defaultNow(),
    /** A receipt number, or the processor's id once one is wired. */
    reference: text('reference').notNull().default(''),
  },
  (t) => [
    index('payments_rental_idx').on(t.rentalId),
    index('payments_tenant_time_idx').on(t.tenantId, t.takenAt),
  ],
);

/**
 * Courier work: taking a vehicle to an address, or fetching it back.
 *
 * Created with the booking, not when somebody gets round to it, so a delivery
 * that nobody has picked up is visible as `status = 'unassigned'` rather than
 * absent. The address lives here because this is the row that goes to the
 * person riding it over.
 */
export const jobs = pgTable(
  'jobs',
  {
    id: serial('id').primaryKey(),
    tenantId: integer('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    rentalId: integer('rental_id')
      .notNull()
      .references(() => rentals.id, { onDelete: 'cascade' }),
    /** 'delivery' | 'collection' */
    kind: text('kind').notNull(),
    address: text('address').notNull().default(''),
    ward: text('ward').notNull().default(''),
    district: text('district').notNull().default(''),
    city: text('city').notNull().default(''),
    latitude: doublePrecision('latitude'),
    longitude: doublePrecision('longitude'),
    /** The zone that priced it. Null when nothing matched and a human priced it. */
    zoneId: integer('zone_id').references(() => stationZones.id, {
      onDelete: 'set null',
    }),
    feeCents: integer('fee_cents').notNull().default(0),
    windowStart: timestamp('window_start', { withTimezone: true }).notNull(),
    windowEnd: timestamp('window_end', { withTimezone: true }).notNull(),
    /** The courier. A membership, not a Clerk id, so the station scope comes with it. */
    assignedMembershipId: integer('assigned_membership_id').references(
      () => memberships.id,
      { onDelete: 'set null' },
    ),
    /** 'unassigned' | 'assigned' | 'en_route' | 'done' | 'failed' */
    status: text('status').notNull().default('unassigned'),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    note: text('note').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('jobs_rental_idx').on(t.rentalId),
    index('jobs_board_idx').on(t.tenantId, t.status, t.windowStart),
    index('jobs_courier_idx').on(t.assignedMembershipId, t.windowStart),
  ],
);

/* ------------------------------------------------------------------------- *
 * Relations
 * ------------------------------------------------------------------------- */

export const stationRelations = relations(stations, ({ many }) => ({
  zones: many(stationZones),
  vehicles: many(vehicles),
}));

export const vehicleRelations = relations(vehicles, ({ many, one }) => ({
  positions: many(vehiclePositions),
  maintenance: many(maintenanceJobs),
  type: one(vehicleTypes, {
    fields: [vehicles.typeId],
    references: [vehicleTypes.id],
  }),
  homeStation: one(stations, {
    fields: [vehicles.homeStationId],
    references: [stations.id],
  }),
}));

export const rentalRelations = relations(rentals, ({ many, one }) => ({
  events: many(rentalEvents),
  payments: many(payments),
  jobs: many(jobs),
  custody: many(collateralCustody),
  customer: one(customers, {
    fields: [rentals.customerId],
    references: [customers.id],
  }),
  vehicle: one(vehicles, {
    fields: [rentals.vehicleId],
    references: [vehicles.id],
  }),
}));

export const customerRelations = relations(customers, ({ many }) => ({
  documents: many(idDocuments),
  rentals: many(rentals),
}));

export const partnerRelations = relations(partners, ({ many }) => ({
  stations: many(partnerStations),
  rentals: many(rentals),
}));

/* ------------------------------------------------------------------------- *
 * Fragments the domain layer reuses
 * ------------------------------------------------------------------------- */

/**
 * Revenue a rental actually took: the price plus the fees it earned.
 *
 * The deposit is deliberately absent — it is the customer's money held, not
 * revenue, and counting it would overstate every day's takings.
 */
export const rentalRevenueSql = sql<number>`coalesce(sum(${rentals.priceCents} + ${rentals.deliveryFeeCents} + ${rentals.lateFeeCents}), 0)`;

/** Money received, as the payments ledger has it. Signed, so refunds subtract. */
export const paymentsTakenSql = sql<number>`coalesce(sum(${payments.amountCents}), 0)`;

/** The statuses that mean a vehicle is not available to be rented right now. */
export const UNAVAILABLE_STATUSES = [
  'reserved',
  'rented',
  'in_transit',
  'maintenance',
  'retired',
] as const;

/** The rental statuses that still hold a vehicle. */
export const HOLDING_STATUSES = ['requested', 'confirmed', 'out'] as const;
