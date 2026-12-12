/**
 * Who is asking — resolved once per request, from the session alone.
 *
 * Every tenant-scoped read takes a `Principal` rather than reading the session
 * itself. That is on purpose: a function that fetches its own identity can be
 * called from anywhere and will happily answer, while one that demands a
 * `Principal` cannot run until a caller has proved who is asking. The compiler
 * then finds the places nobody scoped.
 *
 * The role is read from `memberships`, not from Clerk. Clerk's `publicMetadata`
 * carries a copy so the browser can hide what it should not offer, but a
 * permission the database cannot check is not a permission — a forged client
 * would simply claim a better one.
 */

import { and, eq, inArray, like } from 'drizzle-orm';

import { db } from '@/db';
import {
  membershipPartners,
  membershipStations,
  memberships,
  partnerStations,
  tenants,
} from '@/db/schema';
import { isRole, isStationRole, type Principal, type Role } from '@/lib/roles';

/** Thrown when a signed-in user belongs to no tenant yet. */
export class NoMembershipError extends Error {
  constructor(readonly userId: string) {
    super(`No membership for user ${userId}`);
    this.name = 'NoMembershipError';
  }
}

/**
 * The principal for a Clerk user id, or `null` when they belong to no tenant.
 *
 * `null` and not a throw, because "signed in but not a member" is an ordinary
 * state — the moment between registering and the tenant being created — and
 * the caller decides whether that is an error or a redirect.
 */
export async function principalFor(userId: string): Promise<Principal | null> {
  const [row] = await db
    .select({
      id: memberships.id,
      tenantId: memberships.tenantId,
      role: memberships.role,
    })
    .from(memberships)
    .where(eq(memberships.userId, userId))
    .limit(1);

  if (!row) return null;

  // A role that is not one of the five is a corrupt row, not a lesser role.
  // Refusing beats silently treating it as the weakest one, which would hide
  // the corruption behind a working screen.
  if (!isRole(row.role)) {
    throw new Error(
      `Membership ${row.id} has role "${row.role}", which is not a known role.`,
    );
  }

  const role: Role = row.role;

  // Only fetch the assignment a role can actually use. An admin is scoped by
  // tenant alone; a courier has no partner.
  const needsStations = isStationRole(role);
  const needsPartners = role === 'partner';

  const [stationRows, partnerRows] = await Promise.all([
    needsStations
      ? db
          .select({ stationId: membershipStations.stationId })
          .from(membershipStations)
          .where(eq(membershipStations.membershipId, row.id))
      : Promise.resolve([] as { stationId: number }[]),
    needsPartners
      ? db
          .select({ partnerId: membershipPartners.partnerId })
          .from(membershipPartners)
          .where(eq(membershipPartners.membershipId, row.id))
      : Promise.resolve([] as { partnerId: number }[]),
  ]);

  const assignedPartnerIds = partnerRows.map((r) => r.partnerId);

  /**
   * A partner's stations are the ones their partner records link to, not a list
   * somebody maintains twice. Derived here so every `canSeeStation` check and
   * every `stationScope` filter works for a partner without a second code path.
   */
  const assignedStationIds = needsPartners
    ? assignedPartnerIds.length === 0
      ? []
      : (
          await db
            .select({ stationId: partnerStations.stationId })
            .from(partnerStations)
            .where(inArray(partnerStations.partnerId, assignedPartnerIds))
        ).map((r) => r.stationId)
    : stationRows.map((r) => r.stationId);

  return {
    userId,
    tenantId: row.tenantId,
    membershipId: row.id,
    role,
    assignedStationIds,
    assignedPartnerIds,
  };
}

/**
 * Create a tenant and make this user its owner and first admin.
 *
 * An operator registers, that creates a tenant, and the registering user owns
 * it. Run in one transaction, because a tenant with no admin is a tenant nobody
 * can ever get into.
 *
 * The membership check comes first: calling this twice for the same user would
 * otherwise leave them owning two tenants and seeing neither properly.
 */
export async function createTenantForOwner(
  userId: string,
  name: string,
): Promise<Principal> {
  const existing = await principalFor(userId);
  if (existing) return existing;

  const businessName = name.trim() || 'My rental business';

  return db.transaction(async (tx) => {
    const [tenant] = await tx
      .insert(tenants)
      .values({
        name: businessName,
        slug: await freeSlug(businessName),
        ownerUserId: userId,
      })
      .returning({ id: tenants.id });

    const [membership] = await tx
      .insert(memberships)
      .values({ tenantId: tenant.id, userId, role: 'admin' })
      .returning({ id: memberships.id });

    if (!membership) {
      throw new Error('Tenant was created without an admin; rolling back.');
    }

    return {
      userId,
      tenantId: tenant.id,
      membershipId: membership.id,
      role: 'admin' as const,
      assignedStationIds: [],
      assignedPartnerIds: [],
    };
  });
}

/**
 * A storefront path nobody is using yet.
 *
 * Derived from the business name, because a tourist who is sent
 * `/s/saigon-scooters` can see whose fleet they are looking at, where a random
 * string would tell them nothing. A clash appends a counter rather than a
 * random suffix, so the second Saigon Scooters is `saigon-scooters-2` and still
 * reads as itself.
 *
 * The unique index is what actually guarantees it; this only avoids the common
 * collision so the insert does not have to be retried.
 */
async function freeSlug(name: string): Promise<string> {
  const base =
    name
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'rentals';

  const taken = await db
    .select({ slug: tenants.slug })
    .from(tenants)
    .where(like(tenants.slug, `${base}%`));

  const used = new Set(taken.map((r) => r.slug));
  if (!used.has(base)) return base;

  for (let n = 2; n < 1000; n += 1) {
    const candidate = `${base}-${n}`;
    if (!used.has(candidate)) return candidate;
  }
  return `${base}-${Date.now().toString(36)}`;
}

/** The tenant's own record, for showing its name. */
export async function tenantOf(p: Principal) {
  const [row] = await db
    .select({
      id: tenants.id,
      name: tenants.name,
      slug: tenants.slug,
      ownerUserId: tenants.ownerUserId,
    })
    .from(tenants)
    .where(eq(tenants.id, p.tenantId));
  return row ?? null;
}

/** Everyone in this tenant, for the people screen. */
export async function membersOf(p: Principal) {
  const rows = await db
    .select({
      id: memberships.id,
      userId: memberships.userId,
      role: memberships.role,
      displayName: memberships.displayName,
      createdAt: memberships.createdAt,
    })
    .from(memberships)
    .where(eq(memberships.tenantId, p.tenantId))
    .orderBy(memberships.createdAt);

  if (rows.length === 0) return [];

  // The assignments, in one query each rather than one per member.
  const ids = rows.map((r) => r.id);
  const [stationRows, partnerRows] = await Promise.all([
    db
      .select({
        membershipId: membershipStations.membershipId,
        stationId: membershipStations.stationId,
      })
      .from(membershipStations)
      .where(inArray(membershipStations.membershipId, ids)),
    db
      .select({
        membershipId: membershipPartners.membershipId,
        partnerId: membershipPartners.partnerId,
      })
      .from(membershipPartners)
      .where(inArray(membershipPartners.membershipId, ids)),
  ]);

  return rows.map((r) => ({
    ...r,
    // `null` means the stored role is not one of the five. `principalFor`
    // throws on the same row, because a session cannot proceed on a corrupt
    // role; a *list* of people should still render, with the bad row named so
    // an admin can fix it. Coercing it to the weakest role would hide the
    // corruption behind a screen that looks fine.
    role: isRole(r.role) ? r.role : null,
    storedRole: r.role,
    stationIds: stationRows.filter((s) => s.membershipId === r.id).map((s) => s.stationId),
    partnerIds: partnerRows.filter((s) => s.membershipId === r.id).map((s) => s.partnerId),
  }));
}

/**
 * Change someone's role, within the caller's tenant only.
 *
 * The `tenantId` in the WHERE clause is not decoration: without it an admin of
 * one tenant could re-role a member of another by guessing a membership id.
 *
 * Assignments are cleared when the role changes shape, because a station list
 * left behind on someone who is now a partner is a permission nobody granted.
 */
export async function setMemberRole(
  p: Principal,
  membershipId: number,
  role: Role,
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const updated = await tx
      .update(memberships)
      .set({ role })
      .where(and(eq(memberships.id, membershipId), eq(memberships.tenantId, p.tenantId)))
      .returning({ id: memberships.id });

    if (updated.length === 0) return false;

    if (!isStationRole(role)) {
      await tx
        .delete(membershipStations)
        .where(eq(membershipStations.membershipId, membershipId));
    }
    if (role !== 'partner') {
      await tx
        .delete(membershipPartners)
        .where(eq(membershipPartners.membershipId, membershipId));
    }
    return true;
  });
}

/**
 * Replace which stations a member works.
 *
 * The membership is re-read inside the transaction and checked against the
 * caller's tenant, so a guessed id from another business cannot be assigned a
 * station in this one.
 */
export async function setMemberStations(
  p: Principal,
  membershipId: number,
  stationIds: number[],
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({ id: memberships.id, role: memberships.role })
      .from(memberships)
      .where(and(eq(memberships.id, membershipId), eq(memberships.tenantId, p.tenantId)));

    if (!row) return false;

    await tx
      .delete(membershipStations)
      .where(eq(membershipStations.membershipId, membershipId));

    const unique = [...new Set(stationIds)];
    if (unique.length > 0) {
      await tx
        .insert(membershipStations)
        .values(unique.map((stationId) => ({ membershipId, stationId })));
    }
    return true;
  });
}

/** Replace which partner accounts a `partner` member speaks for. */
export async function setMemberPartners(
  p: Principal,
  membershipId: number,
  partnerIds: number[],
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({ id: memberships.id })
      .from(memberships)
      .where(and(eq(memberships.id, membershipId), eq(memberships.tenantId, p.tenantId)));

    if (!row) return false;

    await tx
      .delete(membershipPartners)
      .where(eq(membershipPartners.membershipId, membershipId));

    const unique = [...new Set(partnerIds)];
    if (unique.length > 0) {
      await tx
        .insert(membershipPartners)
        .values(unique.map((partnerId) => ({ membershipId, partnerId })));
    }
    return true;
  });
}

/**
 * Remove someone from the tenant.
 *
 * The owner is refused: a tenant whose only admin has been removed is a tenant
 * nobody can administer, and "are you sure" is not a guard the database can
 * enforce afterwards.
 */
export async function removeMember(p: Principal, membershipId: number): Promise<boolean> {
  const [target] = await db
    .select({ userId: memberships.userId })
    .from(memberships)
    .where(and(eq(memberships.id, membershipId), eq(memberships.tenantId, p.tenantId)));

  if (!target) return false;

  const tenant = await tenantOf(p);
  if (tenant && tenant.ownerUserId === target.userId) return false;

  const deleted = await db
    .delete(memberships)
    .where(and(eq(memberships.id, membershipId), eq(memberships.tenantId, p.tenantId)))
    .returning({ id: memberships.id });

  return deleted.length > 0;
}

/**
 * The tenant behind a public storefront path, for the booking flow.
 *
 * No principal, because the caller is a member of the public. It returns only
 * what a storefront may show — an id and a name — and never the owner or
 * anything else on the row.
 */
/**
 * A tenant by its id, for a surface that has no principal.
 *
 * `/r/<reference>` is the caller: a customer reading their own booking has no
 * session and no membership, but the page still has to name the operator whose
 * machine they have. Nothing here is scoped, because nothing here is private —
 * a business name and its storefront slug are what the storefront publishes.
 */
export async function tenantOfId(
  id: number,
): Promise<{ id: number; name: string; slug: string } | null> {
  const [row] = await db
    .select({ id: tenants.id, name: tenants.name, slug: tenants.slug })
    .from(tenants)
    .where(eq(tenants.id, id));
  return row ?? null;
}

export async function tenantBySlug(
  slug: string,
): Promise<{ id: number; name: string; slug: string } | null> {
  const [row] = await db
    .select({ id: tenants.id, name: tenants.name, slug: tenants.slug })
    .from(tenants)
    .where(eq(tenants.slug, slug.toLowerCase()));
  return row ?? null;
}
