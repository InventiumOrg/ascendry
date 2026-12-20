# Clerk Organizations as Ascendry's identity layer

Approved 2026-12-13. Supplements `plan.md`, which assumed no organization layer
(`roles.ts:10-15` and `entitlements.ts:11-15` both record that older decision;
both are superseded by this document).

## Why

Three things the self-managed tenant cannot do, in the order they matter:

1. **Nobody can add staff.** `/people` has `saveMember` and `dropMember` but no
   add. A membership row only ever appears from `db:seed` or the first-sign-in
   bootstrap. A real operator lands in an empty tenant with no way to bring in a
   counter clerk. Building the alternative means invite tokens, expiry, an email
   provider, the accept flow, the already-has-an-account split, re-invite and
   revoke. Clerk has all of it.
2. **The subscription belongs to a person.** `entitlements.ts` uses Clerk *user*
   plans, so an operator's plan is attached to the owner's personal account and
   leaves with them.
3. **A user in two tenants is silently broken.** `principalFor` selects with
   `.limit(1)` and no `order by`, so a courier driving for two operators — or a
   hotel partnered with two businesses — gets whichever membership Postgres
   happens to return.

## What this is not

**Postgres stays the authority for row scoping.** Twenty tables carry
`tenant_id` as an integer FK; `assignedStationIds` / `assignedPartnerIds` are
rows in `membership_stations` / `membership_partners`; courier jobs are assigned
to `membership_id`. None of that can live in Clerk. An organization is identity
and billing, mapped one-to-one onto a `tenants` row.

**We do not mount `<OrganizationProfile />`.** Clerk's member list can only show
its own two roles (`org:admin`, `org:member`) and cannot express a station
assignment, so mounting it would put a second, disagreeing roster next to
`/people`. Ascendry's five roles stay in `memberships.role`, which is what every
query scopes by. Clerk's roles are used only for Clerk's own permissions.

**Partners are not organization members.** A hotel is not staff of the operator's
business. `partner` memberships stay database-only.

## Clerk instance configuration

Applied to the development instance on 2026-12-13 (`config_version v1_8c991399`):

| Setting | From | To | Why |
|---|---|---|---|
| `enabled` | `false` | `true` | Organizations on. |
| `max_allowed_memberships` | `5` | `0` (unlimited) | Growth allows 25 people and Fleet is unlimited (`pricing-data.ts:70-115`). A Clerk-level cap would refuse the 6th member of a paying operator and the error would come from the wrong layer. The plan bound is **our** rule and belongs in `entitlements.ts`. |
| `force_organization_selection` | `false` | `false` (unchanged) | Must stay false. Renters hold personal accounts and the public booking flow has no organization; forcing selection would send a tourist to `choose-organization`. |
| `admin_delete_enabled` | `true` | `false` | An org admin must not be able to delete the organization from Clerk's UI. The tenant's fleet, rentals and ledgers hang off that row. |

Production must get the same patch before it is used.

## Schema

Two nullable columns. Nullable is load-bearing, not laziness: the seeded tenants'
members are invented user ids (`seed-owner`, `staff-*`) that do not exist in
Clerk, so seeded tenants can never have real organizations.

- `tenants.clerk_org_id text` — unique where present.
- `memberships.clerk_org_membership_id text` — unique where present. Stored so
  webhook handling is idempotent by id rather than by `(org, user)` pair.

## Resolution order

`currentPrincipal` reads `{ userId, orgId }` from `auth()`:

1. **`orgId` present** → tenant by `clerk_org_id`, then membership by
   `(tenant_id, user_id)`. This is the unambiguous path, and the one that fixes
   the two-tenant bug.
2. **No `orgId`** → membership by `user_id`, now `order by id asc` so it is at
   least deterministic. This path must keep working: it is how the seeded
   tenants and every existing membership are read.

## Bootstrap, and the race we found in production

> **Amended 2026-12-20 by `docs/decisions/0001-renter-and-operator-accounts.md`.**
> The sequence below is unchanged and still lives in `createTenantForOwner`, but
> it is no longer reached on first sign-in. Creating a tenant for whoever
> arrived made every renter the owner-admin of a business (issue #2), which
> contradicted this document's own line 50. Registration now runs from the form
> at `/start`, and the advisory lock still serialises a double submit.

First sign-in logged three `duplicate key value violates unique constraint
"tenants_slug_idx"` errors on 2026-12-13: layout and page each called
`requireScreenPrincipal`, nothing memoised it, and four renders tried to create
the same tenant. Sequence that replaces it:

1. One short transaction: `pg_advisory_xact_lock(hashtext(userId))`, re-check for
   a membership, and insert `tenants` + `memberships` if there is none. Commit.
2. **After** the commit, create the Clerk organization and write back
   `clerk_org_id`.

Step 2 is deliberately outside the transaction. A Clerk API call inside one would
hold a pool connection across a network round trip — the same shape as the
`max: 1` deadlock already fixed in `src/db/index.ts`. If step 2 fails the tenant
still works through resolution path 2, degraded rather than broken, and the next
reconciliation repairs it.

## Webhooks

`POST /api/webhooks/clerk`, already public in `src/middleware.ts`, verified with
`verifyWebhook`. Needs `CLERK_WEBHOOK_SIGNING_SECRET`.

| Event | Action |
|---|---|
| `organizationMembership.created` | Upsert the membership. Role comes from the invitation's `public_metadata.ascendry_role`, defaulting to `station_member` — the least a person can be, never `admin`. |
| `organizationMembership.updated` | Update role and display name. |
| `organizationMembership.deleted` | Delete the membership, **except the tenant owner**. |
| `organization.updated` | Rename the tenant. The storefront slug does not move: a URL already handed to a tourist must not change under them. |
| `organization.deleted` | Null `clerk_org_id` and log. **Never cascade.** Deleting an operator's fleet because a webhook arrived is not a recoverable mistake. |

A missed webhook locks a real employee out of a real shift, so webhooks are not
the only path: `syncMembersFromClerk` reconciles a tenant against Clerk's member
list and runs from `/people`, making the screen self-healing.

## Stages

- **1 — identity.** Config, schema, `src/server/organizations.ts`, resolution
  order, the advisory-locked bootstrap, the webhook route. *This stage.*
- **2 — invitations.** The add-a-person form on `/people`, carrying the Ascendry
  role and station assignments through the invitation's metadata.
- **3 — billing.** Move from user plans to organization plans. Held back
  deliberately: plan slugs are scoped per Dashboard tab and **cannot be moved**,
  so `starter` / `growth` / `fleet` must be recreated under Organization plans
  and `<PricingTable />` switched to `for="organization"`. That is a money change
  on a live instance and needs its own decision.

## Enforcing our own plan bounds

With Clerk's cap lifted, the per-plan people bound (Starter 2, Growth 25, Fleet
unlimited) has no enforcement anywhere. It belongs in `entitlements.ts` next to
the other plan questions, checked when an invitation is created rather than when
it is accepted — refusing someone who has already clicked an emailed link is the
worse of the two failures.
