# Ascendry — bike rental platform: spec and build plan

## Context

`/Users/hoangoanh/Projects/Inventium/ascendry` is an empty repository: a `README.md`
containing the word "ascendry", a `LICENSE`, and a Next.js-shaped `.gitignore`. The only
statement of intent is `.claude/spec.md`, which is four lines long and whose
`Requirements:` list is empty:

> Platform to Track Bike Location, Rentals, Availability, Capacity Planning and Response
> to customer who wants to rent a bike online
> — Use infrastructure like project genesis
> — UI layout like it, but polish it with impeccable skill

The ask is a **real spec to plan against before any code is written**. This plan is that
spec plus the build order, and its first deliverable is to put the spec into the
repository so it outlives this session.

`../genesis` is the sibling to inherit from: a working multi-tenant Next.js 15 monolith
(Inventium — F&B stock and revenue) with the chassis Ascendry needs already solved —
tenancy and role scoping, Clerk auth, Drizzle/Postgres, a Leaflet map, ApexCharts, OTel,
LaunchDarkly, a currency discipline, and a finished impeccable design system.

Intended outcome: one Next.js application serving two audiences — an operator dashboard
for a scooter/e-bike rental business (fleet, locations, availability, rentals, capacity
planning) and a public booking flow for the customer who wants to rent online — on top of
genesis's infrastructure and visual identity.

---

## Decisions locked with the user

| Question | Decision |
|---|---|
| Rental model | **Hybrid.** Station-based, but a bike can be delivered to the customer; return is either drop-off at a station or collection by staff. |
| Audience | **Operator dashboard + public customer booking**, one app. |
| Fleet | **Motorbikes/scooters and e-bikes/e-scooters.** No pedal bicycles → a driving licence is a hard requirement; petrol vehicles have fuel and plates, electric ones have state of charge. |
| Location source | **Seeded/simulated now**, written only through an append-only position ledger; a **magnet tag** feed plugs into one module later. |
| Capacity planning | **All four**: utilisation & idle fleet, demand forecast vs supply, rebalancing/transfer suggestions, maintenance & downtime. |
| Partner channel | Hotels/homestays partnered with a station can see availability and place a rental for their guest. |
| Tenancy | **Multi-tenant SaaS**, porting genesis's `tenants` + `memberships` + `Principal` scoping. |
| Renter payments | **Record-only** (pay on collection), built behind a feature flag so online pre-payment can be switched on without reshaping the schema. |
| Operator billing | **Clerk Billing** — operators buy a platform subscription; entitlements gated with `has()`. No subscription tables, no Stripe webhooks of our own. |
| Money | **Whole US cents stored, VND shown as display-only conversion** — genesis's rule and its rate-and-date-on-screen discipline, ported wholesale. |
| Renter identity | **Both modes.** Guest booking (no account) and an account; the rental carries which. |
| Rental flow modes | **Two.** *Online*: pre-paid, ID and licence verified from uploads, no physical collateral. *Traditional*: on-demand, pay later, physical ID/licence held as collateral at the station. |
| ID documents | **S3 with server-side encryption**, signed URLs, lifecycle deletion. |
| Delivery pricing | **Free near the station**, charged beyond it. |
| Starting point | **Copy genesis, then strip and replace.** |
| Infrastructure | **Vercel + Neon Postgres**, keep **LaunchDarkly** and **OpenTelemetry**. No Docker/K8s path. |
| Design | **Inherit Inventium's design system** (genesis `DESIGN.md` tokens), impeccable used to polish the new screens against it. |

### Assumptions I am proceeding on

- Delivery is modelled as **zones with a fee plus a courier job** — zone 1 (near the
  station) at `fee_cents = 0`, zones beyond it priced — because "free if near the station"
  is a zone-pricing rule, and a delivery that nobody can assign or plan is not operable.
  The free-zone rule is one row, not a code branch.
- Ascendry is its own repository and its own Clerk application; nothing is shared with
  genesis at runtime. Shared code is copied, not packaged (a shared package is a later
  move once both apps have stopped moving).
- "Everything in the spec" is the scope. The phases below are ordered so each one ends at
  something runnable and checkable; I'd suggest a look together after Phase 5, when the
  operator side first reads real data, rather than at the very end.

---

## Phase 0 — put the plan and the spec in the repository

**First action, before anything else: write this plan to `plan.md` at the repository
root**, verbatim, so it is version-controlled and survives the session. Plan mode blocks
writing it until approval, which is the only reason it is not there already.

Then three documents, so the rest of the work has something to be checked against:

- **`.claude/spec.md`** — rewritten from the stub into the full specification: the
  decision table above, the domain model, the role matrix, the two rental flow modes, the
  surface list, and what is deliberately out of scope.
- **`PRODUCT.md`** — the impeccable product schema, in the shape genesis's `PRODUCT.md`
  already uses (`<!-- impeccable:product-schema 1 -->`, then Platform / Users / Purpose /
  Positioning / Operating Context / Capabilities and Constraints / Brand Commitments /
  Evidence on Hand / Product Principles). The impeccable skill reads this; genesis's copy
  is the template.
- **`README.md`** — replace the one-word file with how to run it, modelled on genesis's
  README: the `npm install` → `.env.local` → `db:migrate` → `db:seed` → `dev` sequence,
  the money rule, the ledger rule, the deploy notes, and an honest "known limits".

---

## Phase 1 — the chassis: copy genesis, strip the F&B domain

**Carry over** (from `../genesis`):

| What | Paths |
|---|---|
| Tooling | `package.json`, `tsconfig.json`, `next.config.ts`, `postcss.config.js`, `prettier.config.js`, `eslint.config.mjs`, `drizzle.config.ts` |
| Shell | `src/app/(admin)/AdminShell.tsx`, `src/app/(admin)/layout.tsx`, `src/layout/AppHeader.tsx`, `src/layout/AppSidebar.tsx`, `src/layout/Backdrop.tsx` |
| Context | `src/context/{SidebarContext,ThemeContext,CurrencyContext,TenantContext,AuthContext}.tsx` |
| Tenancy & auth | `src/middleware.ts`, `src/server/principal.ts`, `src/server/session.ts`, `src/lib/roles.ts`, `src/lib/auth*.ts`, `src/app/sign-in`, `src/app/sign-up`, `src/app/sso-callback` |
| Money | `src/lib/currency.ts`, `src/lib/currency-cookie.ts`, `src/lib/exchange-rate.ts`, `src/components/common/{Money,CurrencyToggleButton}.tsx` |
| Map | `src/components/map/{LocationMap,LocationPanel}.tsx`, `src/components/map/pins.ts`, `src/lib/places.ts` |
| Platform | `src/instrumentation.ts`, `src/instrumentation.node.ts`, `src/lib/otel-*.ts`, `src/components/launchdarkly/*` |
| Primitives | `src/components/ui/*`, `src/components/common/*`, `src/components/form/*`, `src/components/tables/*`, `src/components/charts/*`, `src/icons/*`, `src/fonts/*`, `src/app/globals.css` |
| Design | `DESIGN.md`, `.impeccable/config.json`, `.impeccable/design.json` |
| DB plumbing | `src/db/{index,load-env,migrate}.ts` |

**Do not carry over** — genesis's own README names most of these as residue:
`src/app/(admin)/(ui-elements)/`, `(others-pages)/`, `test/`, `api-debug/`,
`auth-header-test/`, `src/app/api/{debug-inventory,test-auth}/`, `src/components/example*`,
`src/lib/{test-auth,debug-token,force-env-token,clear-auth,test-inventory-edit,auth-debug}.ts`,
the whole F&B domain (`recipes`, `pos`, `sales`, `sale`, `orders`, `inventory`,
`warehouse` and their `src/server`, `src/lib` and `src/components` modules), `drizzle/*`
(Ascendry generates its own migration 0000), `.next/`, `node_modules/`, `banner.png`,
`.env.local`, `.DS_Store`.

Rename through: `warehouse` → `station`, `pos` → *(gone; the till has no analogue)*.
`src/lib/places.ts` and the `Place`/`PRECISION_WORD` vocabulary are reused as-is —
Vietnamese ward/district/city addressing is the same problem here.

Ends with: `npm run dev` serving a signed-in empty shell with the Inventium look.

---

## Phase 2 — the schema (`src/db/schema.ts`)

Two rules carried over from genesis, because they are what made that schema trustworthy:

1. **A vehicle's location is never stored as a mutable column.** It is the latest row of
   an append-only `vehicle_positions` ledger — exactly the discipline
   `stock_movements` + `onHandSql` encode in `genesis/src/db/schema.ts`. Every pin on the
   map leads back to the row that put it there, and the magnet-tag feed becomes one more
   `source` value rather than a new way to write state.
2. **A rental's state is the fold of its event ledger.** `rental_events` is append-only;
   `rentals.status` is a denormalised read of it, written in the same transaction.

`tenant_id` on **every** table, referencing `tenants.id`, denormalised onto children
(`station_zones` could reach its tenant through `stations`) for the reason genesis gives:
a filter you have to join for is one somebody eventually forgets, and the cost of
forgetting is one operator reading another's fleet.

**Tenancy (ported, lightly changed)**
- `tenants`, `memberships` — as genesis, with Ascendry's roles.
- `membership_stations` — replaces `membership_warehouses`/`membership_pos`.
- `membership_partners` — which partner account a `partner` membership speaks for.

**Fleet**
- `stations` — name, full address (address/ward/district/city/country), nullable
  `latitude`/`longitude`, `capacity` (parking slots), opening hours.
- `station_zones` — `station_id`, `name`, `radius_m` *or* a ward list, `fee_cents`.
  The near zone is a row with `fee_cents = 0`.
- `vehicle_types` — `class` (`motorbike` | `escooter` | `ebike`), `power`
  (`petrol` | `electric`), `licence_required`, `deposit_cents`, `helmet_count`,
  engine displacement (drives which licence class is legal).
- `vehicles` — `plate`, `vin`, `type_id`, `home_station_id`, `status`
  (`available` | `reserved` | `rented` | `in_transit` | `maintenance` | `retired`),
  `odometer_km`, `registration_expires_at`, `insurance_expires_at`.
- `vehicle_positions` — the ledger: `vehicle_id`, `latitude`, `longitude`,
  `source` (`seed` | `magnet_tag` | `staff` | `station`), `accuracy_m`,
  `battery_pct`, `recorded_at`. Indexed `(vehicle_id, recorded_at desc)`.
- `maintenance_jobs` — `vehicle_id`, `reason`, `due_at`, `due_odometer_km`,
  `opened_at`, `closed_at`.

**Rentals**
- `customers` — `name`, `phone`, `email`, `is_guest`, nullable `clerk_user_id`.
- `id_documents` — `customer_id`, `kind` (`national_id` | `driver_licence` | `passport`),
  `number_last4`, `licence_class`, `expires_at`, nullable `s3_key`, `status`
  (`pending` | `verified` | `rejected`), `verified_by`, `verified_at`, `purge_after`.
  **The full document number and the image are never in the same row as anything a
  report selects.**
- `collateral_custody` — append-only custody of a *physical* document in the traditional
  flow: `rental_id`, `document_kind`, `station_id`, `taken_at`, `taken_by`,
  `returned_at`, `returned_by`. An unreturned ID is a figure the dashboard must surface.
- `rate_plans` — `vehicle_type_id`, nullable `station_id`, `hourly_cents`,
  `daily_cents`, `weekly_cents`, `late_fee_cents_per_hour`, `effective_from`.
- `rentals` — `customer_id`, `station_id`, `vehicle_type_id`, nullable `vehicle_id`
  (assigned at confirmation, not at request), `reference` (the code a guest quotes),
  `flow` (`online` | `traditional`), `pickup` (`station` | `delivery`),
  `dropoff` (`station` | `collection`), `start_at`, `due_at`, `returned_at`, `status`,
  `price_cents`, `deposit_cents`, `delivery_fee_cents`, `late_fee_cents`,
  nullable `partner_id`.
- `rental_events` — append-only: `kind` (`requested` | `confirmed` | `declined` |
  `assigned` | `handed_out` | `extended` | `returned` | `cancelled` | `no_show` |
  `damaged`), `actor_user_id`, `at`, `note`, `odometer_km`, `fuel_pct`, `charge_pct`.
  Fuel at hand-out and fuel at return live here, not on the vehicle.
- `payments` — `rental_id`, `kind` (`deposit` | `balance` | `refund` | `late_fee`),
  `amount_cents`, `method` (`cash` | `card` | `transfer` | `online`), `taken_by`,
  `taken_at`, `status`. Record-only today; the `online` method is the seam.
- `jobs` — courier work: `rental_id`, `kind` (`delivery` | `collection`), `address`,
  `zone_id`, `window_start`, `window_end`, `assigned_membership_id`, `status`,
  `fee_cents`.

**Partners**
- `partners` — `name`, `kind` (`hotel` | `homestay`), contact, `commission_bps`.
- `partner_stations` — which stations a partner draws from.

**No subscription tables.** A tenant's plan and entitlements are read from Clerk Billing
with `has()`; duplicating them in Postgres would create two answers to one question.

**Availability is a query, not a table.** A vehicle is available for `[start, due)` when
it has no overlapping rental, no open maintenance job, and — for electric — enough
charge. One function, `availability(principal, stationId, typeId, window)`, is the only
place that rule exists.

**Roles** (`src/lib/roles.ts`, replacing genesis's five):

| Role | Sees |
|---|---|
| `admin` | Everything in the tenant. The only role that adds people. |
| `station_admin` | Assigned stations: fleet, rentals, staff, pricing. |
| `station_member` | Assigned stations, counter work: hand out, return, verify ID. View-only on money. |
| `courier` | Only the delivery/collection jobs assigned to them. |
| `partner` | Availability at linked stations, and only the rentals they referred. No fleet, no money but their own commission. |

Genesis's `Principal`, `canWrite`, `canSee*`, `*Scope` helpers carry over with
`posScope`/`warehouseScope` becoming `stationScope`, plus `partnerScope`.

---

## Phase 3 — server layer and seed

`src/server/*`, one module per domain, **no HTTP in sight** — genesis's arrangement, kept:
`stations.ts`, `vehicles.ts`, `positions.ts`, `availability.ts`, `rentals.ts`,
`customers.ts`, `documents.ts`, `jobs.ts`, `pricing.ts`, `partners.ts`, `capacity.ts`.
Every exported function takes a `Principal` as its first argument and cannot run without
one — the compiler then finds whatever nobody scoped. `src/server/shared.ts` and
`http.ts` port as-is.

Transactional invariants, each in one place:
- Confirming a rental assigns a vehicle, writes `rental_events`, flips `vehicles.status`
  and prices the rental in **one** transaction.
- Returning a rental writes the return event, the closing position, the late fee if the
  clock says so, the collateral release, and the vehicle's new status — one transaction.

`src/db/seed.ts` (from genesis's, which already does a tenant + 14 days of trading):
one operator, 3 stations, ~40 vehicles across 4 types, rate plans, 2 partners, ~30 days of
rentals across both flows and all four pickup/dropoff combinations, and a position ledger
walking each vehicle along plausible streets. `--reset` behaviour kept.
`scripts/verify-data-layer.ts` ports as the equivalent smoke check.

---

## Phase 4 — API and the ingest seam

`src/app/api/v1/*` — thin route handlers over `src/server`, as genesis has them:
`stations`, `vehicles`, `availability`, `rentals`, `customers`, `documents`, `jobs`,
`partners`, `capacity`.

`src/lib/*-server.ts` / `*-client.ts` pairs are the **only** place a screen reaches for
data — genesis's seam back to microservices, preserved for the same reason.

**`POST /api/v1/ingest/positions`** — the magnet-tag seam, built now and fed by the
seeder: a tokenised endpoint taking `{ tag_id, lat, lng, battery_pct, recorded_at }`,
resolving tag → vehicle, appending to the ledger. `src/lib/position-source.ts` is the one
module a real tag feed replaces, mirroring how `src/lib/exchange-rate.ts` is the one
module a live rate provider replaces. Screens read the ledger and cannot tell the
difference — but every pin names its `source` and its age, because a seeded position is
not the same kind of fact as a measured one.

---

## Phase 5 — operator surfaces

Sidebar groups, replacing genesis's Reading / Stock / Service in `src/layout/AppSidebar.tsx`:

- **Reading** — Dashboard (fleet · demand · revenue)
- **Fleet** — Vehicles, Vehicle types, Map, Maintenance
- **Rentals** — Requests, On the road, Overdue, Returns, All rentals
- **Service** — Stations, Zones & pricing, Delivery jobs, Partners
- **Admin** — People & roles, Subscription

Screens: station list/detail/edit (map + zones, reusing `LocationMap`); vehicle
list/detail/add/edit with the position trace and condition history; a live map of the
fleet (`LocationPanel`); the rentals queue with confirm/decline/assign; the counter flow
(hand out → record ID or collateral → fuel/charge → go); returns; the courier jobs board;
rate plans; people & roles.

**Checkpoint.** This is where the operator side first reads real data end to end — worth
reviewing together before the customer side is built on top of it.

---

## Phase 6 — the customer booking flow

Public routes outside `(admin)`, allowed through `src/middleware.ts`:
`/` (landing), `/rent` (browse availability by station, type, dates),
`/rent/[station]`, `/book` (the form: dates, pickup or delivery address, contact,
flow choice), `/book/confirm`, `/r/[reference]` (a guest's own rental via signed link),
and `/account/rentals` for the account mode.

- **Guest** and **account** both supported; a booking records which, and an account can
  claim a guest booking by reference + phone.
- **Online flow** — uploads ID and licence, verification pending, pre-payment path
  **behind the LaunchDarkly flag `renter-online-payments`**; with the flag off the same
  screen says what will be due on collection. The flag gates a surface, not a schema
  change.
- **Traditional flow** — books without payment or upload, and the confirmation states
  plainly which physical documents to bring, because arriving without them is the common
  way this fails.

---

## Phase 7 — capacity planning

Four surfaces, each drawing the figure against the thing it is measured against — the
house style genesis's `DESIGN.md` is built on (a reading against its envelope, never a
bare KPI card):

1. **Utilisation & idle fleet** — hours rented vs hours available per vehicle, station and
   type over a chosen window; revenue per vehicle; best and worst performers.
2. **Demand forecast vs supply** — observed demand per station per day-part from
   `rentals`, drawn against vehicles actually available, breaches marked. The forecast is
   a stated method (trailing same-weekday mean), printed on the chart, not a black box.
3. **Rebalancing worklist** — where the forecast exceeds supply tomorrow and which
   station has slack, as a list of suggested transfers with the numbers that produced each
   one.
4. **Maintenance & downtime** — due by distance or ride count, how much of the fleet is
   out of play, and when it returns. Registration and insurance expiry sit here too: a
   scooter whose papers lapse tomorrow is downtime that has not happened yet.

Every figure traces to rows. Nothing is a placeholder — genesis's README calls out its own
hardcoded TailAdmin dashboard numbers as a defect, and Ascendry must not inherit the habit.

---

## Phase 8 — partner channel

`/partner` behind the `partner` role: availability at linked stations, book for a guest
(the rental carries `partner_id`), their own referred rentals and commission. No fleet, no
other partner's bookings, no tenant-wide money. The `partnerScope` helper is what enforces
it, in the queries, not in the UI.

---

## Phase 9 — subscriptions, flags, documents

- **Clerk Billing** — `<PricingTable />` on `/pricing` (genesis already has that route to
  model on) and an in-app checkout on `/admin/subscription`; plans defined in the Clerk
  dashboard; entitlements gated with `has()` in `src/lib/entitlements.ts`. Load the
  `claude_ai_Clerk:clerk-billing` skill before writing it.
- **LaunchDarkly** — ported wiring; flags `renter-online-payments`,
  `partner-channel`, `magnet-tag-ingest`.
- **S3 documents** — private bucket, SSE-KMS, lifecycle expiry matching `purge_after`,
  presigned PUT for upload and short-lived presigned GET for the verifying role only.
  On the Vercel→AWS question: **Vercel OIDC federation** is the right answer — Vercel
  issues an OIDC token per request, AWS trusts it, the function assumes an IAM role via
  `@aws-sdk/credential-provider-web-identity`. No long-lived keys in env vars and no
  API Gateway + Lambda hop to maintain. The Lambda path you described works, but it is a
  second deployment target for something the platform already does; I'd keep it as the
  fallback if OIDC can't be configured on the AWS account.
  `src/server/documents.ts` is the only module that touches S3.

---

## Phase 10 — impeccable pass

`DESIGN.md` and `.impeccable/{config,design}.json` come from genesis, so the direction is
inherited rather than invented. Then invoke the `impeccable:impeccable` skill over the new
surfaces with `PRODUCT.md` in place, writing `.impeccable/surfaces/*.md` briefs for the
operator shell, the capacity screens and the public booking flow. The genesis brief
(`.impeccable/surfaces/src-app.md`) is the template, including its hard constraint: a
visual pass changes no route and no behaviour.

---

## Verification

Each phase ends at something checkable, in this order:

1. **Types are the gate.** `next.config.ts` keeps `typescript.ignoreBuildErrors: false`
   from genesis — the data layer lives in this repo, so a broken query must fail
   `npm run build` rather than surface in production.
2. **Schema** — `npm run db:generate` then `npm run db:migrate` against a local Postgres;
   `npm run db:seed` must be idempotent and `-- --reset` must clear and re-seed.
3. **Scoping** — sign in as each of the five roles against the seeded tenant and confirm:
   a `station_member` cannot read another station's vehicles, a `courier` sees only their
   jobs, a `partner` sees only their referrals, and a second seeded tenant is invisible
   from the first. This is the test that matters most; everything else is recoverable.
4. **Ledger truth** — pick a vehicle on the map, open its position trace, and confirm the
   pin equals the latest ledger row and names its source and age. Pick a rental and
   confirm its status equals the fold of `rental_events`.
5. **Both flows end to end** — book online as a guest (flag on and off), confirm, assign,
   hand out, return late, and check the late fee and the deposit; then the traditional
   flow with collateral taken and released. `/r/[reference]` must work from the link and
   fail without it.
6. **Capacity figures** — cross-check one utilisation number and one forecast number
   against a hand-written SQL query over the seed. If a figure cannot be reproduced from
   rows, it does not ship.
7. **Money** — toggle USD/VND in the header and confirm no stored amount moves, and that
   every đồng figure prints its rate and the date that rate was true.
8. **Design** — impeccable's review screenshots at mobile, tablet, desktop and dark, with
   its detector hook clean.
9. **Deploy** — Vercel preview against a Neon pooled connection string, migrations run
   once against the branch database, `OTEL_SDK_DISABLED=true` unless a collector is up.
