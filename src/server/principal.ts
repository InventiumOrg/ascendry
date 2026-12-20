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

import { and, eq, inArray, like, sql } from 'drizzle-orm';

import { db } from '@/db';
import {
  membershipPartners,
  membershipStations,
  memberships,
  partnerStations,
  tenants,
} from '@/db/schema';
import { isRole, isStationRole, type Principal, type Role } from '@/lib/roles';
import { attachOrganization, removeFromOrganization, tenantIdForOrg } from './organizations';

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
 *
 * ## Which tenant, when a person has more than one
 *
 * `orgId` is the active Clerk organization from the session, and it is the
 * answer whenever there is one: a courier who drives for two operators, or a
 * hotel contact who deals with two businesses, has two memberships and only the
 * session knows which hat they are wearing right now.
 *
 * Without an organization this falls back to "their membership", ordered by id
 * so the answer is at least the same on every request. It used to be a bare
 * `limit(1)` with no ordering, which handed back whichever row Postgres felt
 * like and made a two-tenant person quietly unstable. The fallback is not
 * legacy: seeded tenants have no organization at all, by design.
 */
export async function principalFor(
  userId: string,
  orgId?: string | null,
): Promise<Principal | null> {
  const tenantId = orgId ? await tenantIdForOrg(orgId) : null;

  const [row] = await db
    .select({
      id: memberships.id,
      tenantId: memberships.tenantId,
      role: memberships.role,
    })
    .from(memberships)
    .where(
      tenantId === null
        ? eq(memberships.userId, userId)
        : and(eq(memberships.userId, userId), eq(memberships.tenantId, tenantId)),
    )
    .orderBy(memberships.id)
    .limit(1);

  // An active organization that resolves to no membership is a real refusal,
  // not a reason to fall back to another tenant: answering with a different
  // business than the one the session names is how one operator ends up
  // reading another's fleet.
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
 *
 * ## Who calls this
 *
 * `registerOperator`, from the create-your-business form at `/start`, and
 * nothing else. It used to be reached from `requireScreenPrincipal` on arrival
 * at any signed-in screen, which made a business out of every renter who made an
 * account (issue #2); see `docs/decisions/0001-renter-and-operator-accounts.md`.
 *
 * ## Why there is a lock
 *
 * Checking and then inserting is not enough, and production proved it. On the
 * first sign-in of 2026-12-13 the admin layout and the dashboard page each
 * called `requireScreenPrincipal` — which created a tenant back then — nothing
 * memoised it, and four renders raced: all four found no membership, all four
 * inserted the same tenant, one committed and the rest logged
 * `duplicate key value violates unique constraint "tenants_slug_idx"`.
 *
 * `pg_advisory_xact_lock` makes the window a queue instead. The lock is keyed on
 * the user id and released when the transaction ends, so the second caller waits,
 * re-reads, and finds the tenant the first one made. Only one caller is left to
 * race — a double-submitted form — and it is still the cheapest guard available.
 *
 * The Clerk organization is created **after** the commit, never inside the
 * transaction: a network round trip while holding a pool connection is the shape
 * of the `max: 1` deadlock already fixed in `src/db/index.ts`.
 */
export async function createTenantForOwner(
  userId: string,
  name: string,
): Promise<Principal> {
  const existing = await principalFor(userId);
  if (existing) return existing;

  const businessName = name.trim() || 'My rental business';

  const { principal, created } = await db.transaction(async (tx) => {
    // Serialise every concurrent first-arrival for this one user. hashtext is
    // stable for a given string, which is all an advisory lock key needs.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${userId}))`);

    // Re-read inside the lock. Whoever lost the race finds the winner's rows
    // here and returns them instead of inserting a second tenant.
    const [already] = await tx
      .select({
        id: memberships.id,
        tenantId: memberships.tenantId,
        role: memberships.role,
      })
      .from(memberships)
      .where(eq(memberships.userId, userId))
      .orderBy(memberships.id)
      .limit(1);

    if (already && isRole(already.role)) {
      return {
        created: false,
        principal: {
          userId,
          tenantId: already.tenantId,
          membershipId: already.id,
          role: already.role,
          assignedStationIds: [],
          assignedPartnerIds: [],
        } satisfies Principal,
      };
    }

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
      created: true,
      principal: {
        userId,
        tenantId: tenant.id,
        membershipId: membership.id,
        role: 'admin' as const,
        assignedStationIds: [],
        assignedPartnerIds: [],
      } satisfies Principal,
    };
  });

  // Outside the transaction, and only for the caller that actually created the
  // tenant. `attachOrganization` reports its own failures and returns null: a
  // tenant without an organization is still readable through `principalFor`'s
  // user-id path, so a Clerk outage during sign-up costs the organization
  // rather than the account.
  if (created) {
    await attachOrganization(principal.tenantId, businessName, userId);
  }

  return principal;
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
 *
 * The Clerk organization seat goes with the row. Deleting the membership alone
 * would leave a former employee still holding an organization they can switch
 * into — fruitlessly, since every query scopes by `tenant_id`, but an identity
 * that outlives the job is the kind of leftover that eventually becomes a way
 * in. It happens after the delete, so a Clerk outage cannot block a removal
 * somebody has decided on.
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

  if (deleted.length === 0) return false;

  await removeFromOrganization(p, target.userId);
  return true;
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
