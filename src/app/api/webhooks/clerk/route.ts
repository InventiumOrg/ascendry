/**
 * Clerk's side of the roster, arriving as events.
 *
 * Membership is edited in two places — this app's people screen and Clerk's own
 * invitation flow — so one of them has to tell the other. These events are that
 * channel, and `src/middleware.ts` already lets the path through unauthenticated
 * because the signature is the credential.
 *
 * ## What this deliberately refuses to do
 *
 * `organization.deleted` does **not** delete a tenant. A tenant row is the
 * parent of its stations, machines, rentals and every ledger hanging off them,
 * and `onDelete: 'cascade'` would take all of it. An operator's business is not
 * something a webhook gets to end, so the organization link is cleared and the
 * event is logged for a person to look at.
 *
 * ## Delivery is not a guarantee
 *
 * Clerk delivers at least once, out of order, and occasionally not at all. Every
 * handler here is therefore idempotent, and the roster does not depend on this
 * route alone: `syncMembersFromClerk` reconciles the same facts from the people
 * screen, which is what repairs a missed event.
 */

import { verifyWebhook } from '@clerk/nextjs/webhooks';
import { and, eq } from 'drizzle-orm';
import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

import { db } from '@/db';
import { memberships, tenants } from '@/db/schema';
import {
  displayNameFromInvitationMetadata,
  roleFromInvitationMetadata,
} from '@/server/organizations';

/** The events this route acts on. Anything else is acknowledged and ignored. */
const HANDLED = [
  'organization.updated',
  'organization.deleted',
  'organizationMembership.created',
  'organizationMembership.updated',
  'organizationMembership.deleted',
] as const;

async function tenantForOrg(orgId: string) {
  const [row] = await db
    .select({ id: tenants.id, ownerUserId: tenants.ownerUserId })
    .from(tenants)
    .where(eq(tenants.clerkOrgId, orgId))
    .limit(1);
  return row ?? null;
}

export async function POST(request: NextRequest) {
  let event;
  try {
    event = await verifyWebhook(request);
  } catch (error) {
    // An unverifiable body is not a Clerk event, whatever it claims to be.
    console.error('Clerk webhook signature did not verify:', error);
    return NextResponse.json({ error: 'WEBHOOK_SIGNATURE_FAILED' }, { status: 400 });
  }

  if (!(HANDLED as readonly string[]).includes(event.type)) {
    // 200, not 404: Clerk retries anything else, and a subscription we chose
    // not to act on is not a failure.
    return NextResponse.json({ ok: true, ignored: event.type });
  }

  try {
    switch (event.type) {
      case 'organization.updated': {
        const tenant = await tenantForOrg(event.data.id);
        if (!tenant) break;
        // The name follows the organization. The storefront slug does not: a
        // `/s/<slug>` URL already sent to a tourist must not move under them.
        await db
          .update(tenants)
          .set({ name: event.data.name })
          .where(eq(tenants.id, tenant.id));
        break;
      }

      case 'organization.deleted': {
        if (!event.data.id) break;
        const tenant = await tenantForOrg(event.data.id);
        if (!tenant) break;
        await db
          .update(tenants)
          .set({ clerkOrgId: null })
          .where(eq(tenants.id, tenant.id));
        console.warn(
          `Clerk organization ${event.data.id} was deleted. Tenant ${tenant.id} is now ` +
            `unlinked and its people cannot be invited until it is re-attached. ` +
            `No tenant data was removed.`,
        );
        break;
      }

      case 'organizationMembership.created': {
        const orgId = event.data.organization.id;
        const userId = event.data.public_user_data?.user_id;
        if (!userId) break;

        const tenant = await tenantForOrg(orgId);
        if (!tenant) {
          console.warn(
            `Membership for an organization no tenant claims (${orgId}); ignoring.`,
          );
          break;
        }

        // The Ascendry role was pinned to the invitation when it was sent,
        // because acceptance happens days later and nothing else remembers what
        // the inviter chose. A membership created straight through Clerk's API
        // carries no such metadata and lands at the floor role.
        const role = roleFromInvitationMetadata(event.data.public_metadata);
        const named = displayNameFromInvitationMetadata(event.data.public_metadata);
        const displayName =
          named ||
          [event.data.public_user_data?.first_name, event.data.public_user_data?.last_name]
            .filter(Boolean)
            .join(' ')
            .trim() ||
          event.data.public_user_data?.identifier ||
          '';

        // Idempotent on (tenant, user), which is the unique index. A redelivery
        // updates the Clerk ids rather than failing on a duplicate — the shape
        // of bug that put three errors in the production log on 2026-12-13.
        await db
          .insert(memberships)
          .values({
            tenantId: tenant.id,
            userId,
            role,
            displayName,
            clerkOrgMembershipId: event.data.id,
          })
          .onConflictDoUpdate({
            target: [memberships.tenantId, memberships.userId],
            set: { clerkOrgMembershipId: event.data.id },
          });
        break;
      }

      case 'organizationMembership.updated': {
        const userId = event.data.public_user_data?.user_id;
        if (!userId) break;

        const tenant = await tenantForOrg(event.data.organization.id);
        if (!tenant) break;

        // Only Clerk's own two roles can arrive here, and they cannot express a
        // station admin. So a demotion to member is not applied over a role this
        // app set: the database is the authority on what somebody may read, and
        // overwriting `station_admin` with `station_member` because Clerk only
        // knows two words would quietly take a station away from them.
        if (event.data.role === 'org:admin') {
          await db
            .update(memberships)
            .set({ role: 'admin', clerkOrgMembershipId: event.data.id })
            .where(
              and(eq(memberships.tenantId, tenant.id), eq(memberships.userId, userId)),
            );
        } else {
          await db
            .update(memberships)
            .set({ clerkOrgMembershipId: event.data.id })
            .where(
              and(eq(memberships.tenantId, tenant.id), eq(memberships.userId, userId)),
            );
        }
        break;
      }

      case 'organizationMembership.deleted': {
        const userId = event.data.public_user_data?.user_id;
        if (!userId) break;

        const tenant = await tenantForOrg(event.data.organization.id);
        if (!tenant) break;

        if (userId === tenant.ownerUserId) {
          // The owner is never removed. `tenants.owner_user_id` says they are
          // the one person who cannot be locked out of their own business.
          console.warn(
            `Refused to remove the owner of tenant ${tenant.id} on a Clerk event.`,
          );
          break;
        }

        await db
          .delete(memberships)
          .where(and(eq(memberships.tenantId, tenant.id), eq(memberships.userId, userId)));
        break;
      }
    }
  } catch (error) {
    // A 500 asks Clerk to retry, which is what we want for a transient fault.
    console.error(`Clerk webhook ${event.type} failed:`, error);
    return NextResponse.json({ error: 'WEBHOOK_HANDLER_FAILED' }, { status: 500 });
  }

  return NextResponse.json({ ok: true, handled: event.type });
}
