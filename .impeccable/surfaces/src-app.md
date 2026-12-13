---
version: 1
slug: "src-app"
primary_target: "src/app"
related_targets: ["src/components","src/layout","src/app/globals.css","DESIGN.md"]
---

# Surface brief — Ascendry (operator shell, capacity screens, public booking)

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

**Chassis, re-dressed** — `AdminShell`, `AppSidebar`, `AppHeader`, the `Money` /
`CurrencyToggleButton` pair, `LocationMap` / `LocationPanel`, `EnvelopeTrace` / `RowTrace`
/ `LevelBar`, and everything under `src/components/ui`. These came from genesis carrying
genesis's world. Their behaviour is unchanged and must keep working; their surface was
replaced along with the rest.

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

**THESIS:** Ascendry is a console, and a console answers three questions before it is
read: what is out, what is late, and where is it. The arrangement is the one this
category already uses — a white menu, a row of counts, a list beside a map — built at a
level the category usually does not reach. Expression lives in precision, not in novelty.

**OWN-WORLD:** Fleet Console. White paper floating on a cool grey ground `#F5F5F9`, one
shadow and no borders. Console indigo `#5A5FE0` carries every action: the active menu
pill, primary buttons, links, and the step a rental is standing on now. Four semantics,
each meaning exactly one thing — green `#16A34A` free or settled, amber `#D97706` due
soon, red `#DC2626` overdue or destructive, grey `#8592A3` out of play. Live orange
`#E35D0C` is a reading that just landed. Public Sans does every job, including figures,
which are tabular; there is no mono face, because mono-as-costume is what made the
previous world read as a printed page. 6px on a card, 4px on a control, a pill on a badge.
Light is primary and not negotiable: these screens are read at a counter in tropical
daylight and outdoors on a courier's phone.

**Replacement, not refinement.** The world this brief used to carry — slate-teal rail,
probe amber, envelope teal, Chivo and Chivo Mono, hairlines, nothing rounded past 2px —
is retired. The owner's verdict on it was that it "doesn't feel the tech in it, more like
a newspaper than a platform", and the replacement direction was pinned to a working admin
console rather than rolled. Product truth carried across intact: the position ledger, the
event ledger, the cents-and-đồng rule, the provenance rule, the role scoping.

**STORY:** The operator lands on the fleet console. Four tiles say how many machines are
free, out, overdue and in the shop, each one a link to the list behind it. Under them, one
card: down the left, every machine on the road ranked by when it is due back, each row
carrying its own progress bar coloured by state and the age and source of its last fix;
filling the rest, the map those rows are plotted on. They work from the top of the list
down. Counter staff open one rental and see only the moves it can legally make. The renter
opens a storefront on a phone, sees what is actually free for their dates with a real
price, and books — then holds one link that is the whole of their access to it.

**FIRST VIEWPORT (operator):** A 260px white menu, grouped Reading / Fleet / Rentals /
Service / Admin, the active item a filled indigo pill lit by a shadow of its own colour,
everything else quiet grey. A floating top bar. Work area on `#F5F5F9`: page heading, then
four stat tiles, then the console card split 344px / rest — the ranked board of what is
out on the left, the live map on the right, inside one container. Below it, the panel that
says what the map does not know: machines that never reported, machines quiet over a day,
the share of readings that came from a tag rather than a person, stations without
coordinates. Every count prints what it is counted against.

**FIRST VIEWPORT (public, 390px):** Operator name and station, then the date window as the
first control because nothing can be priced without it. Below, one card per machine type:
name, licence class, count free for those dates against the count at that station, and the
price for the window with its lines (3 days × ₫180,000 each) rather than a single total.
No carousel, no hero image, no machine the operator cannot actually rent out.

**FORM:** The modern admin console, pinned by the owner to a working reference and built
at full craft — its structure and density, not its brand. The reference's own palette was
not copied: its success green fails contrast as a text colour, so the role was kept and
the value replaced.

**FINISH:** unreviewed and undocumented is unfinished; this build ends with the finish
review, the verdict, DESIGN.md rewritten from the shipped artifact, and every shipping
raster carrying its provenance.

## Signature move

**The console pairing.** A list ranked by what is due soonest set beside the map it is
plotted on, inside one card — so comparing a row against a pin never crosses a gap between
containers. The ranking is the point: a board ordered by name buries the row that needs
somebody. Each row carries a progress bar whose fill colour is its state, so one mark says
both how far through the hire it is and whether that is a problem.

Its second form is the **provenance line** under every position: the source, the age in
words, the accuracy where a device gave one. A figure appears beside what qualifies it, or
not at all. That rule is older than this world and outlived it.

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
