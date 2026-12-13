/**
 * The one module that talks to Clerk Organizations.
 *
 * A Clerk organization is a tenant's **identity**: where staff are invited, and
 * eventually where the subscription lives. It is never what a query scopes by.
 * That is `tenant_id`, an integer this database owns, on all twenty tables. A
 * `tenants` row can outlive its organization, and the seeded tenants have none
 * at all, so every read path has to work without one.
 *
 * Keeping Clerk's API in a single file is the same seam `src/lib/exchange-rate.ts`
 * uses for currency: if the identity provider changes, one module changes.
 *
 * ## Clerk's roles are not Ascendry's roles
 *
 * Clerk's default role set has two entries, `org:admin` and `org:member`, and
 * cannot express "station admin at these two stations". Ascendry's five roles
 * and their assignments stay in `memberships`, `membership_stations` and
 * `membership_partners`. Clerk's role is set only so Clerk's own permission
 * checks behave: our admin is its admin, everyone else is a member.
 *
 * The intended Ascendry role rides along on the invitation's `publicMetadata`,
 * because an invitation is accepted days after it is sent and by then nothing
 * else remembers what the inviter chose.
 */

import { clerkClient } from '@clerk/nextjs/server';
import { and, eq, inArray, isNotNull, ne } from 'drizzle-orm';

import { db } from '@/db';
import { memberships, tenants } from '@/db/schema';
import { type Principal, type Role, canManageUsers, isRole } from '@/lib/roles';

/** What Clerk is told, derived from what we already decided. */
function clerkRoleFor(role: Role): 'org:admin' | 'org:member' {
  return role === 'admin' ? 'org:admin' : 'org:member';
}

/**
 * The Ascendry role carried on an invitation.
 *
 * Defaults to `station_member` — the least a person can be — because a missing
 * or unreadable value must not mint an admin. An invitation that lost its
 * metadata is a person who can work a counter, not a person who can add people.
 */
export const DEFAULT_INVITED_ROLE: Role = 'station_member';

export function roleFromInvitationMetadata(metadata: unknown): Role {
  if (metadata && typeof metadata === 'object') {
    const value = (metadata as Record<string, unknown>).ascendry_role;
    if (isRole(value)) return value;
  }
  return DEFAULT_INVITED_ROLE;
}

/** The metadata key, written once so the webhook and the inviter agree. */
export function invitationMetadata(role: Role, displayName: string) {
  return { ascendry_role: role, ascendry_display_name: displayName };
}

export function displayNameFromInvitationMetadata(metadata: unknown): string {
  if (metadata && typeof metadata === 'object') {
    const value = (metadata as Record<string, unknown>).ascendry_display_name;
    if (typeof value === 'string') return value.slice(0, 120);
  }
  return '';
}

/* -------------------------------------------------------------------------- */
/*  Bootstrap                                                                 */
/* -------------------------------------------------------------------------- */

/**
 * Give a freshly created tenant its Clerk organization.
 *
 * The one function here that does not take a `Principal`, because it runs
 * during the first sign-in, before there is one. Called **after** the tenant's
 * transaction has committed, never inside it: a Clerk round trip while holding
 * a pool connection is the shape of the `max: 1` deadlock already fixed in
 * `src/db/index.ts`.
 *
 * Returns the organization id, or `null` when Clerk refused. Null is a
 * degraded tenant, not a broken one — `principalFor` still resolves it by user
 * id — so a Clerk outage during sign-up costs the organization, not the account.
 */
export async function attachOrganization(
  tenantId: number,
  name: string,
  ownerUserId: string,
): Promise<string | null> {
  try {
    const client = await clerkClient();
    const org = await client.organizations.createOrganization({
      name,
      createdBy: ownerUserId,
      // No slug: the instance has organization slugs disabled, and the public
      // identity of an operator is `tenants.slug`, which is ours and already
      // printed on storefront URLs.
      publicMetadata: { ascendry_tenant_id: tenantId },
    });

    await db.update(tenants).set({ clerkOrgId: org.id }).where(eq(tenants.id, tenantId));

    // The creator's membership arrives by webhook too. Claim it here as well so
    // the owner's row is correct even if that webhook is never delivered.
    const created = await client.organizations
      .getOrganizationMembershipList({ organizationId: org.id, limit: 10 })
      .catch(() => null);
    const mine = created?.data.find((m) => m.publicUserData?.userId === ownerUserId);
    if (mine) {
      await db
        .update(memberships)
        .set({ clerkOrgMembershipId: mine.id })
        .where(and(eq(memberships.tenantId, tenantId), eq(memberships.userId, ownerUserId)));
    }

    return org.id;
  } catch (error) {
    // Deliberately swallowed and reported, not rethrown. The caller is the
    // first screen a new operator ever sees.
    console.error(`Could not create a Clerk organization for tenant ${tenantId}:`, error);
    return null;
  }
}

/* -------------------------------------------------------------------------- */
/*  Reads                                                                     */
/* -------------------------------------------------------------------------- */

/** The tenant an organization id stands for, or null if none does. */
export async function tenantIdForOrg(orgId: string): Promise<number | null> {
  const [row] = await db
    .select({ id: tenants.id })
    .from(tenants)
    .where(eq(tenants.clerkOrgId, orgId))
    .limit(1);
  return row?.id ?? null;
}

async function orgIdForTenant(tenantId: number): Promise<string | null> {
  const [row] = await db
    .select({ clerkOrgId: tenants.clerkOrgId })
    .from(tenants)
    .where(eq(tenants.id, tenantId))
    .limit(1);
  return row?.clerkOrgId ?? null;
}

/** Thrown when a surface asks for organization work on a tenant that has none. */
export class NoOrganizationError extends Error {
  constructor(tenantId: number) {
    super(
      `Tenant ${tenantId} has no Clerk organization, so people cannot be invited to it. ` +
        `Seeded tenants are deliberately in this state: their members are invented user ids.`,
    );
    this.name = 'NoOrganizationError';
  }
}

/**
 * Whether this tenant can invite anybody at all.
 *
 * A screen has to be able to say "this business has no organization" out loud,
 * because the alternative is an invite form that silently never works. The
 * seeded tenants are permanently in that state.
 */
export async function hasOrganization(p: Principal): Promise<boolean> {
  return (await orgIdForTenant(p.tenantId)) !== null;
}

export type PendingInvitation = {
  id: string;
  emailAddress: string;
  role: Role;
  displayName: string;
  createdAt: Date;
};

/** Invitations sent and not yet accepted, for the people screen to list. */
export async function pendingInvitations(p: Principal): Promise<PendingInvitation[]> {
  if (!canManageUsers(p)) return [];

  const orgId = await orgIdForTenant(p.tenantId);
  if (!orgId) return [];

  const client = await clerkClient();
  const list = await client.organizations.getOrganizationInvitationList({
    organizationId: orgId,
    status: ['pending'],
    limit: 100,
  });

  return list.data.map((row) => ({
    id: row.id,
    emailAddress: row.emailAddress,
    role: roleFromInvitationMetadata(row.publicMetadata),
    displayName: displayNameFromInvitationMetadata(row.publicMetadata),
    createdAt: new Date(row.createdAt),
  }));
}

/* -------------------------------------------------------------------------- */
/*  Writes                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * Invite somebody to this tenant by email.
 *
 * Clerk owns the token, its expiry, the email and the accept flow. What this
 * adds is the Ascendry role, pinned to the invitation so the webhook that fires
 * on acceptance knows what to write.
 */
export async function inviteToTenant(
  p: Principal,
  input: { emailAddress: string; role: Role; displayName?: string },
): Promise<PendingInvitation> {
  if (!canManageUsers(p)) {
    throw new Error('Only an admin adds people.');
  }
  if (input.role === 'partner') {
    // A hotel is not staff of the rental business. Partner access is a database
    // membership and a partner login, not a seat in the operator's organization.
    throw new Error('A partner is not invited to the organization; add them under Partners.');
  }

  const orgId = await orgIdForTenant(p.tenantId);
  if (!orgId) throw new NoOrganizationError(p.tenantId);

  const emailAddress = input.emailAddress.trim().toLowerCase();
  if (!emailAddress.includes('@')) throw new Error('That is not an email address.');

  const displayName = (input.displayName ?? '').trim();

  const client = await clerkClient();
  const invitation = await client.organizations.createOrganizationInvitation({
    organizationId: orgId,
    emailAddress,
    role: clerkRoleFor(input.role),
    inviterUserId: p.userId,
    publicMetadata: invitationMetadata(input.role, displayName),
  });

  return {
    id: invitation.id,
    emailAddress: invitation.emailAddress,
    role: input.role,
    displayName,
    createdAt: new Date(invitation.createdAt),
  };
}

/** Withdraw an invitation that has not been accepted. */
export async function revokeInvitation(p: Principal, invitationId: string): Promise<void> {
  if (!canManageUsers(p)) throw new Error('Only an admin withdraws an invitation.');

  const orgId = await orgIdForTenant(p.tenantId);
  if (!orgId) throw new NoOrganizationError(p.tenantId);

  const client = await clerkClient();
  await client.organizations.revokeOrganizationInvitation({
    organizationId: orgId,
    invitationId,
    requestingUserId: p.userId,
  });
}

/**
 * Take somebody out of the organization as well as out of `memberships`.
 *
 * Called by the people screen's remove action, so a dropped member loses the
 * seat and not merely the database row — otherwise they keep an organization
 * they can still switch into.
 */
export async function removeFromOrganization(p: Principal, userId: string): Promise<void> {
  if (!canManageUsers(p)) throw new Error('Only an admin removes people.');

  const orgId = await orgIdForTenant(p.tenantId);
  if (!orgId) return;

  const client = await clerkClient();
  await client.organizations
    .deleteOrganizationMembership({ organizationId: orgId, userId })
    .catch((error) => {
      // Already gone on Clerk's side is the state we wanted.
      console.warn(`Clerk had no membership to remove for ${userId}:`, error);
    });
}

/* -------------------------------------------------------------------------- */
/*  Reconciliation                                                            */
/* -------------------------------------------------------------------------- */

export type SyncReport = {
  added: number;
  updated: number;
  removed: number;
  /** True when this tenant has no organization, so nothing was compared. */
  skipped: boolean;
};

/**
 * Make `memberships` match Clerk's member list for this tenant.
 *
 * Webhooks are delivered at least once, out of order, and sometimes not at all.
 * A missed `organizationMembership.created` is a real employee who cannot start
 * their shift, so the roster cannot depend on delivery alone: this runs from the
 * people screen, which makes that screen self-healing.
 *
 * The owner is never removed, whatever Clerk says. An operator locked out of
 * their own tenant by a reconciliation pass is the worst outcome available here.
 */
export async function syncMembersFromClerk(p: Principal): Promise<SyncReport> {
  const report: SyncReport = { added: 0, updated: 0, removed: 0, skipped: false };
  if (!canManageUsers(p)) return { ...report, skipped: true };

  const [tenant] = await db
    .select({ clerkOrgId: tenants.clerkOrgId, ownerUserId: tenants.ownerUserId })
    .from(tenants)
    .where(eq(tenants.id, p.tenantId))
    .limit(1);

  if (!tenant?.clerkOrgId) return { ...report, skipped: true };

  const client = await clerkClient();
  const live = await client.organizations.getOrganizationMembershipList({
    organizationId: tenant.clerkOrgId,
    limit: 500,
  });

  const here = await db
    .select({
      id: memberships.id,
      userId: memberships.userId,
      role: memberships.role,
      clerkOrgMembershipId: memberships.clerkOrgMembershipId,
    })
    .from(memberships)
    .where(eq(memberships.tenantId, p.tenantId));

  const byUser = new Map(here.map((row) => [row.userId, row]));
  const seen = new Set<string>();

  for (const member of live.data) {
    const userId = member.publicUserData?.userId;
    if (!userId) continue;
    seen.add(userId);

    const name =
      [member.publicUserData?.firstName, member.publicUserData?.lastName]
        .filter(Boolean)
        .join(' ')
        .trim() ||
      member.publicUserData?.identifier ||
      '';

    const existing = byUser.get(userId);
    if (!existing) {
      // In Clerk but not here: the `created` webhook was missed. The role Clerk
      // knows is only admin-or-member, so an unknown person joins at the floor
      // and an admin promotes them on this same screen.
      await db.insert(memberships).values({
        tenantId: p.tenantId,
        userId,
        role: member.role === 'org:admin' ? 'admin' : DEFAULT_INVITED_ROLE,
        displayName: name,
        clerkOrgMembershipId: member.id,
      });
      report.added += 1;
      continue;
    }

    if (existing.clerkOrgMembershipId !== member.id || (name && !existing.role)) {
      await db
        .update(memberships)
        .set({ clerkOrgMembershipId: member.id })
        .where(eq(memberships.id, existing.id));
      report.updated += 1;
    }
  }

  // Here but not in Clerk. Only rows that claim an organization membership are
  // candidates: a database-only row — a partner, or a seeded member — was never
  // in Clerk to begin with and removing it would be a data loss bug.
  const orphans = here.filter(
    (row) => row.clerkOrgMembershipId !== null && !seen.has(row.userId),
  );
  const removable = orphans.filter((row) => row.userId !== tenant.ownerUserId);

  if (removable.length > 0) {
    await db.delete(memberships).where(
      and(
        eq(memberships.tenantId, p.tenantId),
        ne(memberships.userId, tenant.ownerUserId),
        isNotNull(memberships.clerkOrgMembershipId),
        inArray(
          memberships.id,
          removable.map((row) => row.id),
        ),
      ),
    );
    report.removed = removable.length;
  }

  return report;
}
