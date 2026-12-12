/**
 * Hotels and homestays that place rentals for their guests.
 *
 * The partner channel is a read of availability plus one write — a booking —
 * and nothing else. A partner never sees the fleet, another partner's guests, or
 * the operator's trade at the station they draw from. `partnerScope` is what
 * enforces that, in the queries; the surface merely declines to draw what the
 * queries would not return anyway.
 */

import { and, asc, eq, gte, inArray, sql } from 'drizzle-orm';

import { db } from '@/db';
import { partnerStations, partners, rentals, stations } from '@/db/schema';
import { canWrite, partnerScope, type Principal } from '@/lib/roles';

export type Partner = {
  id: number;
  name: string;
  kind: 'hotel' | 'homestay';
  contactName: string;
  phone: string;
  email: string;
  address: string;
  commissionBps: number;
  createdAt: Date;
  /** Stations this partner draws availability from. */
  stationIds: number[];
  stationNames: string[];
  /** Rentals they have referred, and what those earned in commission. */
  referrals: number;
  commissionCents: number;
};

export async function listPartners(p: Principal): Promise<Partner[]> {
  const allowed = partnerScope(p);
  const conditions = [eq(partners.tenantId, p.tenantId)];
  if (allowed !== null) {
    if (allowed.length === 0) return [];
    conditions.push(inArray(partners.id, allowed));
  }

  const rows = await db
    .select({
      id: partners.id,
      name: partners.name,
      kind: partners.kind,
      contactName: partners.contactName,
      phone: partners.phone,
      email: partners.email,
      address: partners.address,
      commissionBps: partners.commissionBps,
      createdAt: partners.createdAt,
      referrals: sql<number>`(
        select count(*) from ${rentals}
        where ${rentals.partnerId} = ${partners.id}
          and ${rentals.status} in ('out', 'returned')
      )`.mapWith(Number),
      /**
       * Commission on what the rental earned, not on the deposit: the deposit is
       * the guest's money held, and paying a hotel a share of it would be
       * paying out money the operator never took.
       */
      commissionCents: sql<number>`coalesce((
        select round(sum(
          (${rentals.priceCents} + ${rentals.deliveryFeeCents} + ${rentals.lateFeeCents})
          * ${partners.commissionBps} / 10000.0
        ))
        from ${rentals}
        where ${rentals.partnerId} = ${partners.id}
          and ${rentals.status} in ('out', 'returned')
      ), 0)`.mapWith(Number),
    })
    .from(partners)
    .where(and(...conditions))
    .orderBy(asc(partners.name));

  if (rows.length === 0) return [];

  const links = await db
    .select({
      partnerId: partnerStations.partnerId,
      stationId: partnerStations.stationId,
      stationName: stations.name,
    })
    .from(partnerStations)
    .innerJoin(stations, eq(stations.id, partnerStations.stationId))
    .where(
      inArray(
        partnerStations.partnerId,
        rows.map((r) => r.id),
      ),
    );

  return rows.map((r) => ({
    ...r,
    stationIds: links.filter((l) => l.partnerId === r.id).map((l) => l.stationId),
    stationNames: links.filter((l) => l.partnerId === r.id).map((l) => l.stationName),
  })) as Partner[];
}

export async function getPartner(p: Principal, id: number): Promise<Partner | null> {
  const rows = await listPartners(p);
  return rows.find((r) => r.id === id) ?? null;
}

export async function createPartner(
  p: Principal,
  input: {
    name: string;
    kind?: string;
    contactName?: string;
    phone?: string;
    email?: string;
    address?: string;
    commissionBps?: number;
    stationIds?: number[];
  },
): Promise<number | null> {
  if (!canWrite(p)) return null;

  return db.transaction(async (tx) => {
    const [row] = await tx
      .insert(partners)
      .values({
        tenantId: p.tenantId,
        name: input.name.trim(),
        kind: input.kind ?? 'hotel',
        contactName: input.contactName ?? '',
        phone: input.phone ?? '',
        email: input.email ?? '',
        address: input.address ?? '',
        commissionBps: input.commissionBps ?? 0,
      })
      .returning({ id: partners.id });

    const stationIds = [...new Set(input.stationIds ?? [])];
    if (stationIds.length > 0) {
      // Only stations in this tenant: a guessed id must not link a partner to
      // another operator's yard.
      const owned = await tx
        .select({ id: stations.id })
        .from(stations)
        .where(and(eq(stations.tenantId, p.tenantId), inArray(stations.id, stationIds)));

      if (owned.length > 0) {
        await tx
          .insert(partnerStations)
          .values(owned.map((s) => ({ partnerId: row.id, stationId: s.id })));
      }
    }

    return row?.id ?? null;
  });
}

export async function setPartnerStations(
  p: Principal,
  partnerId: number,
  stationIds: number[],
): Promise<boolean> {
  if (!canWrite(p)) return false;

  const partner = await getPartner(p, partnerId);
  if (!partner) return false;

  return db.transaction(async (tx) => {
    await tx.delete(partnerStations).where(eq(partnerStations.partnerId, partnerId));

    const unique = [...new Set(stationIds)];
    if (unique.length === 0) return true;

    const owned = await tx
      .select({ id: stations.id })
      .from(stations)
      .where(and(eq(stations.tenantId, p.tenantId), inArray(stations.id, unique)));

    if (owned.length > 0) {
      await tx
        .insert(partnerStations)
        .values(owned.map((s) => ({ partnerId, stationId: s.id })));
    }
    return true;
  });
}

export async function updatePartner(
  p: Principal,
  id: number,
  input: {
    name?: string;
    kind?: string;
    contactName?: string;
    phone?: string;
    email?: string;
    address?: string;
    commissionBps?: number;
  },
): Promise<boolean> {
  if (!canWrite(p)) return false;

  const updated = await db
    .update(partners)
    .set({
      ...(input.name !== undefined ? { name: input.name.trim() } : {}),
      ...(input.kind !== undefined ? { kind: input.kind } : {}),
      ...(input.contactName !== undefined ? { contactName: input.contactName } : {}),
      ...(input.phone !== undefined ? { phone: input.phone } : {}),
      ...(input.email !== undefined ? { email: input.email } : {}),
      ...(input.address !== undefined ? { address: input.address } : {}),
      ...(input.commissionBps !== undefined ? { commissionBps: input.commissionBps } : {}),
    })
    .where(and(eq(partners.id, id), eq(partners.tenantId, p.tenantId)))
    .returning({ id: partners.id });

  return updated.length > 0;
}

/**
 * What a partner has earned over a window, for their own surface.
 *
 * Scoped by `partnerScope`, so a partner reading this sees their own figures and
 * an operator reading it sees every partner's.
 */
export async function commissionSince(
  p: Principal,
  since: Date,
): Promise<{ partnerId: number; partnerName: string; referrals: number; commissionCents: number }[]> {
  const allowed = partnerScope(p);
  const conditions = [eq(rentals.tenantId, p.tenantId), gte(rentals.createdAt, since)];
  if (allowed !== null) {
    if (allowed.length === 0) return [];
    conditions.push(inArray(rentals.partnerId, allowed));
  }

  return db
    .select({
      partnerId: partners.id,
      partnerName: partners.name,
      referrals: sql<number>`count(*)`.mapWith(Number),
      commissionCents: sql<number>`coalesce(round(sum(
        (${rentals.priceCents} + ${rentals.deliveryFeeCents} + ${rentals.lateFeeCents})
        * ${partners.commissionBps} / 10000.0
      )), 0)`.mapWith(Number),
    })
    .from(rentals)
    .innerJoin(partners, eq(partners.id, rentals.partnerId))
    .where(and(...conditions, inArray(rentals.status, ['out', 'returned'])))
    .groupBy(partners.id, partners.name)
    .orderBy(asc(partners.name));
}
