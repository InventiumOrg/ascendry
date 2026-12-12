---
version: 1
slug: "src-app"
primary_target: "src/app"
related_targets: ["src/components","src/layout","src/app/globals.css","DESIGN.md"]
---

# Surface brief — Phoenix (operator shell, capacity screens, public booking)

## Scope

Three surface groups, one visual system.

**Operator shell** — the signed-in `(admin)` tree: the three dashboards (fleet, demand,
revenue), vehicles (list, detail, new, edit), the fleet map, vehicle types, maintenance,
the rentals queue (requests, on the road, overdue, all) and a rental's counter page,
stations (list, detail, form), rates, delivery jobs, partners, customers, people & roles,
subscription, the partner console, and a customer's own rentals.

**Public booking** — `/s/[slug]` (browse availability), `/s/[slug]/book` (the form),
`/r/[reference]` (a guest's own booking by its link), `/r` (the finder), the landing page,
`/pricing`, sign-in and sign-up.

Not public, despite its name: `/error-404` sits inside the signed-in tree and answers 307
to `/sign-in`. An unauthenticated stranger who mistypes a URL is redirected to sign-in
rather than shown a 404. That is current behaviour, recorded here rather than designed
around, because this pass changes no route.

**Chassis, inherited** — `AdminShell`, `AppSidebar`, `AppHeader`, the `Money` /
`CurrencyToggleButton` pair, `LocationMap` / `LocationPanel`, `EnvelopeTrace` / `RowTrace`
/ `LevelBar`, and everything under `src/components/ui`. These already carry the direction
and must keep working; they get attention only where a Phoenix screen uses them in a way
genesis did not.

Visitor mode: **Operate**.

## Audience, job, constraints

Three readers, one encoding.

The **operator** owns one to several stations and is asking two questions all day: can I
say yes to the person in front of me, and is tomorrow going to hold. They read at a desk
and on a phone away from the station.

**Counter staff** work one screen at a time under time pressure with a customer waiting.
A counter screen's job is to show only the moves that are legal right now and to make the
illegal ones absent rather than disabled-and-explained.

The **renter** is often a tourist on a phone, on mobile data, possibly not reading English
as a first language, standing outdoors. They are deciding whether to trust a stranger with
a deposit. The public surfaces are read in direct sun, which is why light is primary.

Hard constraint, from the plan: **a visual pass changes no route and no behaviour.** The
theme toggle, the currency toggle and the role scoping are existing behaviour and keep
working; both themes are designed.

Two product constraints that are design constraints here:

- **Every đồng figure prints its rate and the date that rate was true.** Money is stored
  in US cents; VND is a conversion. The rate note is part of the mark, not a footnote.
- **Every position names its source and its age.** A tag reading and a seeded reading must
  not look alike. This is the one place where honest provenance beats a clean map.

## Direction contract

**THESIS:** Every quantity that moves is drawn as its actual trace against the envelope it
was supposed to stay inside, so a fleet reads as a process under control or getting away —
never as a snapshot. Inherited from Inventium and unchanged: see the note at the head of
`DESIGN.md`. Here the tracked quantity is **machines free to rent at a station**, against
the par that station needs to keep in order to say yes to the next walk-up.

**OWN-WORLD:** Process-control instrumentation. Slate-teal `#0E2A33` owns the nav rail as
one flat field; the work area is technical white `#F4F6F7`. Probe amber `#C86A12` draws
every actual trace, envelope teal `#0F7F8C` every target band at 13% fill with hairline
bounds, breach red `#C8321F` every crossing — a station with nothing free, an overdue
rental, a lapsed registration. Device-pixel hairlines `#CBD6DA` divide; nothing rounded
past 2px; no gradient, no glass, no glow. Chivo carries UI and monumental tabular figures,
Chivo Mono carries plates, tag ids, booking references, units, axis labels and state words
— measurement only. A retired machine or a closed station desaturates to `#8A979C`
instead of taking a badge; a machine stuck in maintenance the forecast needs stays breach
red, because somebody is supposed to act on it.

**STORY:** The operator lands and sees, in one mark, how many machines are free across
their stations and whether that level has been holding inside its par envelope through the
day; a breach is already labelled with which station and when. They scan down to the
stations table where each row repeats the same trace at row scale, and act on the rows
outside the band. Counter staff open one rental and see only the moves it can legally
make. The renter opens a storefront on a phone, sees what is actually free for their dates
with a real price, and books — then holds one link that is the whole of their access to it.

**FIRST VIEWPORT (operator):** Slate-teal rail left (232px, grouped Reading / Fleet /
Rentals / Service / Admin, work-waiting counts right-aligned in mono, active item inverted
to white with an amber inset edge). Work area: breadcrumb, page heading. Below it one
full-width trace region that owns its band — machines free over the last 14 days in amber
against the teal par envelope, the monumental figure and its denominator set to its left,
the breach dotted and timed in place — and under it the per-station table repeating the
same encoding at row scale: station in Chivo, right-aligned free / fleet / par in tabular
figures, a 128px row trace. Below that panel, "Right now": five readouts in one row, each
printing what it is measured against (free of the fleet, promised but not collected,
overdue against the return time, off the road as a share of the fleet, revenue per machine
against how many earned at all). No readout stands without its denominator.

**FIRST VIEWPORT (public, 390px):** Operator name and station, then the date window as the
first control because nothing can be priced without it. Below, one card per machine type:
name, licence class in mono, count free for those dates against the count at that station,
and the price for the window with its lines (3 days × ₫180,000) rather than a single
total. No carousel, no hero image, no machine the operator cannot actually rent out.

**FORM:** Inherited process-control trace-against-envelope. Not re-rolled: the chassis,
the tokens and the marks come from Inventium, and re-rolling a form would make one product
read as two.

**FINISH:** unreviewed and undocumented is unfinished; this build ends with the finish
review, the verdict, DESIGN.md updated from the shipped artifact, and every shipping
raster carrying its provenance.

## Signature move

The par envelope trace, one encoding everywhere a quantity changes over time: actual in
amber, target band in teal, crossing marked and timed. Full width on the dashboards,
128px per row in tables, inline on a rental's price. Length is time, height is quantity,
fill is state; nothing in the mark is decorative.

Its second form is the **provenance line** under every position: source word in mono, age
in words, accuracy where a device gave one. It is the same honesty rule as the envelope —
a figure appears beside what qualifies it, or not at all.

## Unresolved

- **Par per station does not exist in the backend.** `capacity.ts` derives a par from
  trailing demand, and the method is printed on the chart rather than hidden. Where a
  station has too little history, the trace draws without an envelope and the state word
  says "no par set". Letting an operator set par by hand is not in this pass.
- **Renter payments are not wired to any processor.** The flag `renterOnlinePayments` is
  off and the schema has the seam. Every surface that would show a paid state currently
  says what will be due on collection; none of them imply a card was charged.
- **No live exchange-rate provider ships.** With none configured the rate is a stated
  placeholder and labels itself as one on screen.
- **No real tag hardware exists.** 18 of 40 seeded machines carry a tag so the mixed-
  provenance case is the one being designed against, not the all-measured case.
