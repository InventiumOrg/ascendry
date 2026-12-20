# A renter account and an operator account are different things

Decided 2026-12-20, fixing [#2](https://github.com/InventiumOrg/ascendry/issues/2).

This is the first entry in `docs/decisions/`. One file per decision a person on
the team made, so the next reader can tell a settled choice from an accident.

## The decision

**Signing up makes an account. Founding a business is a separate act.**

- A signed-in user with **no `memberships` row is a renter.** Not an error, not a
  user waiting for setup, and not a weaker kind of staff. They have no tenant, no
  role and no console.
- A **business is created only from `/start`**, by `registerOperator`, with a name
  somebody typed. Nothing else in the application creates a tenant.
- The five roles in `src/lib/roles.ts` are **all operator-side**, and there is
  deliberately **no sixth role for a renter** — a role would put them in a tenant.
- A renter's rentals are `customers` rows **inside the shops they rented from**,
  found by `customers.clerk_user_id` across tenants. Their own surfaces are
  scoped by their Clerk id, never by a tenant.
- `/go` is the **only** place that decides where a signed-in person lands.

## What it replaces

`(admin)/layout.tsx` called `ensurePrincipal()` on every signed-in screen, and
that created a tenant for any user without one. So every renter who made an
account became the owner-admin of a business called "My business", with a Clerk
organization attached.

Three things followed, all reported as one issue:

| Symptom | Why |
|---|---|
| A guest booking could never be claimed | `claim()` compared the rental's tenant to the claimer's own invented tenant; they can never match |
| "My rentals" was always empty | It read `customerForUser(principal.tenantId, …)` against that same empty tenant |
| A tourist saw an operator console | Every auth path pushed `/dashboard`, and nothing said they were not an operator |

## Why this reading and not another

Both of the records this repository already had say the separation was intended,
so this is a defect against them rather than a new product direction:

- `plan.md:45` — "**Renter identity.** Both modes. Guest booking (no account) and
  an account; the rental carries which."
- `plan-clerk-orgs.md:50` — `force_organization_selection` "must stay false.
  **Renters hold personal accounts** and the public booking flow has no
  organization; forcing selection would send a tourist to
  `choose-organization`."

An organization layer that renters are deliberately kept out of only means
something if a renter can exist without one.

## Costs accepted

- **An operator has one extra screen.** Sign up, then name the business. The
  alternative — guessing intent from a sign-up form — guesses wrong for the
  tourist, who is the commoner case.
- **A booking made while signed out is still not linked to an account.** A
  session is the only thing that links one, so a guest booking still has to be
  claimed with its reference and phone number. That path now works.

## Not done here

Existing databases may hold tenants and Clerk organizations created for renters
by the old behaviour. `npm run db:renter-tenants` reports them and **deletes
nothing**: a tenant's deletion cascades across twenty tables, and
`plan-clerk-orgs.md` already records that an organization's deletion must never
cascade to the fleet behind it. The development database had none when this
landed; production is to be checked with the same script.
