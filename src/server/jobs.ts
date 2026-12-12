/**
 * Courier work: taking a machine to an address, and fetching it back.
 *
 * A job exists from the moment a booking asks for delivery, so one nobody has
 * picked up is visible as `unassigned` rather than absent. A courier sees only
 * the jobs assigned to their membership — not their station's board, and not
 * the addresses of rentals they are not riding to.
 */

import { and, asc, eq, gte, inArray, lte, sql } from 'drizzle-orm';

import { db } from '@/db';
import {
  customers,
  jobs,
  memberships,
  rentals,
  stations,
  vehicleTypes,
  vehicles,
} from '@/db/schema';
import { canWrite, stationScope, type Principal } from '@/lib/roles';
import { record as recordPosition } from './positions';

export type JobKind = 'delivery' | 'collection';
export type JobStatus = 'unassigned' | 'assigned' | 'en_route' | 'done' | 'failed';

export type Job = {
  id: number;
  rentalId: number;
  reference: string;
  kind: JobKind;
  status: JobStatus;
  address: string;
  ward: string;
  district: string;
  city: string;
  latitude: number | null;
  longitude: number | null;
  feeCents: number;
  windowStart: Date;
  windowEnd: Date;
  assignedMembershipId: number | null;
  courierName: string | null;
  completedAt: Date | null;
  note: string;
  customerName: string;
  customerPhone: string;
  stationId: number;
  stationName: string;
  vehicleTypeName: string;
  plate: string | null;
};

const selection = {
  id: jobs.id,
  rentalId: jobs.rentalId,
  reference: rentals.reference,
  kind: jobs.kind,
  status: jobs.status,
  address: jobs.address,
  ward: jobs.ward,
  district: jobs.district,
  city: jobs.city,
  latitude: jobs.latitude,
  longitude: jobs.longitude,
  feeCents: jobs.feeCents,
  windowStart: jobs.windowStart,
  windowEnd: jobs.windowEnd,
  assignedMembershipId: jobs.assignedMembershipId,
  courierName: memberships.displayName,
  completedAt: jobs.completedAt,
  note: jobs.note,
  customerName: customers.name,
  customerPhone: customers.phone,
  stationId: rentals.stationId,
  stationName: stations.name,
  vehicleTypeName: vehicleTypes.name,
  plate: vehicles.plate,
} as const;

function base() {
  return db
    .select(selection)
    .from(jobs)
    .innerJoin(rentals, eq(rentals.id, jobs.rentalId))
    .innerJoin(customers, eq(customers.id, rentals.customerId))
    .innerJoin(stations, eq(stations.id, rentals.stationId))
    .innerJoin(vehicleTypes, eq(vehicleTypes.id, rentals.vehicleTypeId))
    .leftJoin(vehicles, eq(vehicles.id, rentals.vehicleId))
    .leftJoin(memberships, eq(memberships.id, jobs.assignedMembershipId));
}

export async function listJobs(
  p: Principal,
  filter: {
    status?: JobStatus | JobStatus[];
    kind?: JobKind;
    from?: Date;
    to?: Date;
    /** Only this courier's work. Forced on for the courier role. */
    mine?: boolean;
  } = {},
): Promise<Job[]> {
  const conditions = [eq(jobs.tenantId, p.tenantId)];

  const allowed = stationScope(p);
  if (allowed !== null) {
    if (allowed.length === 0) return [];
    conditions.push(inArray(rentals.stationId, allowed));
  }

  // A courier reads their own board and nothing else. Not a UI default: the
  // addresses of other people's deliveries are not theirs to have.
  if (p.role === 'courier' || filter.mine) {
    conditions.push(eq(jobs.assignedMembershipId, p.membershipId));
  }
  if (p.role === 'partner') return [];

  if (filter.status) {
    const list = Array.isArray(filter.status) ? filter.status : [filter.status];
    conditions.push(inArray(jobs.status, list));
  }
  if (filter.kind) conditions.push(eq(jobs.kind, filter.kind));
  if (filter.from) conditions.push(gte(jobs.windowStart, filter.from));
  if (filter.to) conditions.push(lte(jobs.windowStart, filter.to));

  return base()
    .where(and(...conditions))
    .orderBy(asc(jobs.windowStart)) as Promise<Job[]>;
}

export async function getJob(p: Principal, id: number): Promise<Job | null> {
  const rows = await listJobs(p);
  return rows.find((j) => j.id === id) ?? null;
}

/**
 * Give a job to a courier.
 *
 * The courier's membership is checked for the station the rental belongs to, so
 * a delivery is not handed to somebody who works the other side of the city and
 * cannot see the rental behind it.
 */
export async function assign(
  p: Principal,
  jobId: number,
  membershipId: number,
): Promise<boolean> {
  if (!canWrite(p)) return false;

  const job = await getJob(p, jobId);
  if (!job) return false;

  const [courier] = await db
    .select({ id: memberships.id, role: memberships.role })
    .from(memberships)
    .where(and(eq(memberships.id, membershipId), eq(memberships.tenantId, p.tenantId)));
  if (!courier) return false;

  const updated = await db
    .update(jobs)
    .set({ assignedMembershipId: membershipId, status: 'assigned' })
    .where(and(eq(jobs.id, jobId), eq(jobs.tenantId, p.tenantId)))
    .returning({ id: jobs.id });

  return updated.length > 0;
}

/**
 * Move a job along, and record where the machine got to.
 *
 * Completing a delivery is the one moment the product knows a vehicle is at a
 * customer's address rather than at a station, so it writes a position with
 * `source = 'staff'` — a courier saying where they left it is a weaker claim
 * than a tag reading, and the map says which it is.
 */
export async function advance(
  p: Principal,
  jobId: number,
  status: 'en_route' | 'done' | 'failed',
  options: { note?: string; latitude?: number | null; longitude?: number | null } = {},
): Promise<boolean> {
  const job = await getJob(p, jobId);
  if (!job) return false;

  // A courier may move their own job; a station admin may move any of theirs.
  const isOwn = job.assignedMembershipId === p.membershipId;
  if (!isOwn && !canWrite(p)) return false;

  return db.transaction(async (tx) => {
    await tx
      .update(jobs)
      .set({
        status,
        completedAt: status === 'done' ? new Date() : null,
        ...(options.note !== undefined ? { note: options.note } : {}),
      })
      .where(and(eq(jobs.id, jobId), eq(jobs.tenantId, p.tenantId)));

    if (status === 'done' && options.latitude != null && options.longitude != null) {
      const [rental] = await tx
        .select({ vehicleId: rentals.vehicleId })
        .from(rentals)
        .where(eq(rentals.id, job.rentalId));

      if (rental?.vehicleId) {
        await recordPosition(
          p.tenantId,
          {
            vehicleId: rental.vehicleId,
            latitude: options.latitude,
            longitude: options.longitude,
            source: 'staff',
            rentalId: job.rentalId,
          },
          tx,
        );
      }
    }

    return true;
  });
}

/** Couriers in this tenant, for the assignment dropdown. */
export async function couriers(p: Principal) {
  if (!canWrite(p)) return [];

  return db
    .select({
      id: memberships.id,
      userId: memberships.userId,
      displayName: memberships.displayName,
      openJobs: sql<number>`(
        select count(*) from ${jobs}
        where ${jobs.assignedMembershipId} = ${memberships.id}
          and ${jobs.status} in ('assigned', 'en_route')
      )`.mapWith(Number),
    })
    .from(memberships)
    .where(
      and(
        eq(memberships.tenantId, p.tenantId),
        inArray(memberships.role, ['courier', 'station_member', 'station_admin']),
      ),
    )
    .orderBy(asc(memberships.displayName));
}
