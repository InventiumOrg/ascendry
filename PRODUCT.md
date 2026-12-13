# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Primary: the **owner or manager of a scooter rental business** with a few stations in a
Vietnamese city, who needs to know where the fleet is, what is rentable tomorrow, what
each machine earned and what it cost to keep on the road. The dashboard, the fleet map and
the capacity surfaces are built for this reader.

Secondary: **counter staff at a station**, who hand vehicles out and take them back. Their
screens are used standing up, often with a customer waiting and a phone in the other hand.
They verify a licence, take or release a physical ID held as collateral, and record fuel or
charge at hand-out and return.

Secondary: **couriers**, who deliver a vehicle to an address and collect it afterwards.
They see a day's jobs and nothing else.

Secondary: the **renter** — frequently a tourist, often on a phone, often on a poor
connection, choosing between this and the shop next door. They browse what is free, book
it, and need to be told plainly what to bring and what it will cost.

Secondary: **staff at a partner hotel or homestay**, who check availability at the station
they are tied to and place a rental for their guest.

## Product Purpose

Ascendry keeps a rental fleet and the money it makes in agreement. Every vehicle has a
recorded position, every rental is a chain of recorded events, and every figure the
operator reads traces to the rows that produced it. Success is the owner trusting the
fleet and revenue numbers without walking the yard to count, and the renter getting a
straight answer about what is free and what it costs.

## Positioning

**The fleet is tracked as a history, not a snapshot.** A vehicle's location is the latest
row of an append-only ledger, and a rental's state is the fold of its own events — so
"where was this scooter on Tuesday" and "who handed it out with a quarter tank" are
queries rather than recollections. A plain booking calendar does not know where the machine
is; a plain tracker does not know what it earned. Ascendry joins the two through the rental.

It also refuses a choice the category forces: a rental is either fully online, pre-paid
with documents verified from uploads, or traditional, on demand with the physical ID held
at the counter. Both are first-class, because both are how this trade actually works in
Vietnam.

## Operating Context

- **Stations** hold the fleet and carry full street addresses down to ward, district, city
  and country, with optional coordinates and a parking capacity. Each has **delivery
  zones**: the near zone is free, zones beyond it are priced.
- **Vehicles** are petrol scooters or electric bikes. Petrol ones carry a plate and a fuel
  reading; electric ones carry state of charge, which is a condition of being rentable at
  all. Both carry an odometer, registration expiry and insurance expiry.
- **Position** is an append-only ledger per vehicle, with the source named on every row
  (`seed`, `magnet_tag`, `staff`, `station`). Today the rows are seeded; a magnet tag will
  write them later through the same endpoint.
- **Rentals** run from request through confirmation, vehicle assignment, hand-out,
  possible extension, and return — each step a row in `rental_events`. Collection and
  return are each either at a station or at an address, which makes four combinations and a
  courier job for the ones involving an address.
- **Documents.** A driving licence is required to ride. The online flow verifies an ID card
  and licence from uploaded images held in encrypted S3 storage with a deletion date; the
  traditional flow holds the physical documents and records the custody.
- **Money** is stored in whole US cents. A reader may view đồng, and any đồng figure names
  the rate used and the date that rate was true.
- **Tenancy.** Many rental businesses use the platform; `tenant_id` is on every table and
  every query is scoped by a resolved principal. Operators pay a subscription through
  Clerk Billing.
- Users sign in through Clerk. The landing page, the browse and booking flow, a guest's own
  rental link, sign-in, sign-up and the SSO callback are public; everything else is not.

## Capabilities and Constraints

- **Stack:** Next.js 15 App Router, React 19, TypeScript, Tailwind CSS v4, Clerk for auth
  and billing, Drizzle ORM over Postgres, Leaflet for maps, LaunchDarkly for flags,
  OpenTelemetry for traces and logs. Deployed to Vercel against Neon Postgres; the dev
  server runs on port 8080.
- **Charts are hand-written SVG, not a charting library.** The one mark this product draws
  is the par envelope trace, and a general-purpose library would be a large dependency
  whose defaults fight the design system on every axis label and every tooltip.
- **Type errors fail the build on purpose.** The data layer lives in this repository, so a
  broken query is a defect rather than something to discover in production.
- **Feature flags:** `renter-online-payments` gates renter card payment,
  `partner-channel` gates the partner surface, `magnet-tag-ingest` gates the live tag feed.
  A flag gates a surface, never a schema shape.
- **Availability is computed**, never stored: no overlapping rental, no open maintenance
  job, and enough charge if electric.
- **Known constraint:** positions are seeded. The ingest endpoint and the ledger are real,
  and every pin says so, but no hardware reports yet.
- **Known constraint:** renter payments are recorded, not taken. `payments` holds what was
  owed and what was received; no processor is wired on that path.

## Brand Commitments

The name is **Ascendry**. The visual identity is **its own**, and `DESIGN.md` is the
binding document.

It began inherited from Inventium, the F&B sibling: a slate-teal nav field, technical
white work area, probe amber, Chivo and Chivo Mono, and the house rule that a quantity is
drawn against the envelope it was meant to stay inside. That world was **replaced**. Read
back on a rental fleet it looked like a printed record of a system rather than the system
— the owner's verdict was that it "doesn't feel the tech in it, more like a newspaper than
a platform." The replacement direction was **pinned by the owner to a working admin
console**, not chosen by taste or by a roll, and the commitment is to that: the modern
console canon built at full craft.

**The standing commitments:**

- **Fleet Console is the world.** White paper on a cool grey ground, one shadow and no
  borders; console indigo `#5A5FE0` carries every action; four semantics each meaning
  exactly one thing (green free, amber due soon, red overdue, grey out of play).
- **One typeface, Public Sans**, self-hosted, carrying real tabular figures. There is no
  mono face, and mono is never used to signify "technical".
- **Light is primary.** These screens are read at a counter in tropical daylight and
  outdoors on a phone. Dark is supported, never the default.
- **The console pairing is the signature:** a board ranked by what is due soonest beside
  the map it is plotted on, in one card.
- **The reference's structure, not its brand.** The pinned console's layout and density
  were taken; its palette was not — its success green fails contrast as a text colour, so
  the role was kept and the value replaced.

The two products are no longer meant to read as siblings. No logo, voice guide or identity
constraint beyond `DESIGN.md` has been established.

## Evidence on Hand

- All domain data is seeded: a main operator with three stations, roughly forty vehicles,
  a month of rentals across both flows and a walked position ledger, plus a deliberately
  tiny second operator that exists only so cross-tenant leakage is detectable. It is
  plausible, not real, and no screenshot of it may be presented as a customer's data.
- **No customers, testimonials, case studies, press, pricing benchmarks or usage figures
  exist.** Future work must not invent them. The subscription plans are whatever is defined
  in the Clerk dashboard; nothing in this repository claims a price.
- No placeholder metrics are permitted on any surface. Genesis shipped TailAdmin demo
  numbers on its dashboard and its own README calls them a defect; nothing of that kind is
  carried over.

## Product Principles

1. **Every figure is earned.** It traces to rows, and a reader can reach them. A number
   nobody can reproduce from the ledger does not ship.
2. **A position has a provenance.** Seeded, measured by a tag, or typed by a person — the
   surface says which, and how old it is. Treating the three alike would be the one lie the
   product cannot afford.
3. **The counter is under pressure.** Hand-out, return, licence check and collateral are
   used standing, one-handed, with someone waiting. They stay fast and forgiving.
4. **Both flows are real.** Nothing may assume a renter pre-paid online, and nothing may
   assume a physical ID is in the drawer.
5. **Multi-station, multi-tenant by default.** Every question about a vehicle, a rental or
   revenue has a "which station" answer, and no query may be written without a tenant.
6. **Say what to bring.** The commonest way a rental fails is a renter arriving without the
   documents. The booking confirmation is explicit about them.
