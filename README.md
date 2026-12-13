# Ascendry — scooter and e-bike rental platform

Where every vehicle is, what is rentable, what it earned, and an answer for the customer
who wants to rent one online.

One Next.js application: the screens, the data layer and the HTTP API live together and
talk to one Postgres database. It serves an **operator dashboard** and a **public booking
flow** from the same codebase, for **many rental businesses** — every table carries a
tenant and every query is scoped to one.

The specification is `.claude/spec.md`. The build order is `plan.md`. The visual direction
is `DESIGN.md`, inherited from the sibling product Inventium (`../genesis`), whose chassis
this application is built on.

## Running it

```bash
npm install
cp .env.example .env.local        # then fill in DATABASE_URL and the Clerk keys
createdb ascendry                  # any Postgres 14+ will do
npm run db:migrate                # create the tables
npm run db:seed                   # two operators, 4 stations, a month of rentals
npm run dev                       # http://localhost:8080
```

`npm run db:seed -- --reset` clears every table and seeds again.

The seed makes **two** operators. Saigon Scooters is the one with a story: three stations,
forty machines, a month of rentals across both flows, a walked position ledger. Hanoi
Wheels is four machines and one rental, and exists only so cross-tenant leakage is
detectable — a check against a tenant id nobody owns catches a query with no filter, but
only real rows belonging to somebody else catch a query filtered on the wrong column.

### Checking it

```bash
npm run db:verify                 # 28 read-only checks against the seeded data
npm run db:verify-lifecycle       # walks one rental all the way through (writes)
npm run lint
npx tsc --noEmit                  # types are the gate; the build runs this too
```

`db:verify` reads through the same domain functions the screens use and compares them with
hand-written SQL. It covers role scoping for all five roles, cross-tenant isolation, that a
pin equals the latest ledger row, that a rental's status matches its events, and that the
pricing rules hold. If a figure cannot be reproduced from rows, it fails here.

`db:verify-lifecycle` books an already-overdue rental and walks it to the end: confirm,
hand out with the physical documents taken, return late. It asserts that the rental's
status, the machine's status, the custody ledger and the event chain all move together —
a transaction that writes three of those four is the kind of bug that only shows up at a
counter. It leaves its rental behind; re-seed if you want the story back exactly.

## How it is put together

```
src/db/          schema, migrations, seed — Drizzle over node-postgres
src/server/      the backend: one module per domain, no HTTP in sight
src/app/api/v1/  route handlers, a thin shell over src/server
src/lib/         the screens' data layer; *-server.ts call src/server directly
src/app/         the surfaces themselves
```

Every function in `src/server` takes a `Principal` as its first argument and cannot run
without one. A function that fetches its own identity can be called from anywhere and will
happily answer; one that demands a principal cannot run until a caller has proved who is
asking, and the compiler then finds whatever nobody scoped.

### A vehicle's location is never stored

It is the latest row of an append-only `vehicle_positions` ledger — one row per report,
each naming its `source`: `seed`, `magnet_tag`, `staff` or `station`. Every pin on the map
leads back to the row that put it there, so "where was this scooter on Tuesday" is a query
over history rather than a recollection, and a magnet tag reporting for real becomes one
more source value rather than a new way to write state.

**Positions are seeded today.** The ingest endpoint and the ledger are real; no hardware
reports yet. Every pin names its source and its age on screen, because a seeded position is
not the same kind of fact as a measured one.

### A rental's state is the fold of its events

`rental_events` is append-only — requested, confirmed, assigned, handed out, extended,
returned, and the unhappy ones. `rentals.status` is a denormalised read of that chain,
written in the same transaction. Confirming a rental assigns a vehicle, writes the event,
flips the vehicle's status and prices the rental in one transaction; returning one writes
the return, the closing position, any late fee, the collateral release and the vehicle's new
status in another.

### Money is stored as whole US cents

`rate_plans`, `rentals` and `payments` hold integers in cents, so $1.14 is `114`. Cents and
not dollars because the columns are integers: dollars would round every rate to the nearest
dollar, and a float would let two rentals of the same scooter disagree about what was taken.

A reader views either USD or VND, chosen from the header. **đồng is a conversion for
display only** — no đồng figure is ever stored, so switching the view cannot move a stored
amount. Every screen showing đồng names the rate it used and the date that rate was true.
The choice lives in a cookie so Server Components render it directly.

### Two rental flows

**Online** — pre-paid, with an ID card and driving licence verified from uploaded images;
no physical document is held. **Traditional** — on demand, pay later, with the physical ID
and licence taken as collateral at the counter and `collateral_custody` recording who holds
what and until when. A rental records which flow it used, because the two differ in what
must be true before a vehicle leaves.

Either flow collects at a station or takes delivery, and returns at a station or is
collected — four combinations, and a courier job for the ones involving an address.

## Deploying to Vercel

1. Import the repository. The app is at the repository root, so no Root Directory setting
   is needed.
2. Add a Postgres database — Vercel's first-party Postgres is Neon, and the integration
   sets `DATABASE_URL` for you. **Use the pooled connection string** (Neon's `-pooler`
   host): every serverless instance opens its own connections.
3. Set the other variables from `.env.example`: the Clerk keys,
   `NEXT_PUBLIC_BACKEND_API_URI=/api/v1`, the AWS role for document storage, and
   `OTEL_SDK_DISABLED=true` unless a collector is running.
4. Run the migrations against the production database once:
   `DATABASE_URL=<pooled url> npm run db:migrate`.

Type errors fail the build on purpose: the data layer lives here, so a broken query is a
defect rather than something to discover in production.

## Known limits

- **Positions are seeded.** As above. The magnet-tag feed replaces one module,
  `src/lib/position-source.ts`, and nothing else.
- **Renter payments are recorded, not taken.** `payments` holds what was owed and what was
  received; no processor is wired on that path, and the online pre-payment surface sits
  behind the `renter-online-payments` flag. Operator subscriptions *are* charged, through
  Clerk Billing.
- **No live exchange rate.** `NEXT_PUBLIC_USD_VND_RATE` is a number somebody typed, and a
  đồng figure is only as current as the date beside it. `src/lib/exchange-rate.ts` has the
  provider seam; nothing is registered in it.
- **Entry is USD only.** Rates and fees are typed in dollars, because that is what is
  stored. Typing đồng would bank a figure that drifts the moment the rate moves.
- **The demand forecast is a trailing same-weekday mean**, printed on the chart beside the
  figure it produced. It is a stated method, not a model.
- **Serverless shape.** Function request bodies cap around 4.5 MB, which is why document
  images are uploaded straight to S3 with a presigned URL rather than through the app.
- **Par is derived, not set.** A station's par comes from the trailing mean of rentals
  started, up to 1.5× it. An operator cannot yet type their own. Where history is too thin
  the trace draws with no envelope and says "no par set" rather than inventing a band.
- **No tag hardware reports yet.** `POST /api/v1/ingest/positions` is real and tested — it
  refuses a bad token, an unknown tag, impossible coordinates, and a reading timestamped in
  the future or hours stale — but every row in the ledger today came from the seeder.
  Eighteen of the forty seeded machines carry a tag, so the surfaces are built against the
  mixed case rather than the tidy one.
- **Charts are hand-written SVG.** There is no charting library. The product draws one
  mark, the par envelope trace, and a general-purpose library's defaults fight the design
  system on every axis label.
