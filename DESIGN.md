---
name: Ascendry
description: A fleet console. White paper on a cool grey ground, one indigo carrying every action, and a semantic set that says what a machine is doing right now.
colors:
  indigo-500: "#5a5fe0"
  indigo-600: "#4a4fd0"
  indigo-700: "#3d41b0"
  indigo-50: "#eeeefc"
  free-green: "#16a34a"
  free-green-50: "#e7f7ed"
  due-amber: "#d97706"
  due-amber-50: "#fcf3e0"
  overdue-red: "#dc2626"
  overdue-red-50: "#fdeaea"
  live-orange: "#e35d0c"
  info-cyan: "#0891b2"
  ground: "#f5f5f9"
  paper: "#ffffff"
  divider: "#e4e6e8"
  muted: "#8592a3"
  body: "#646e78"
  heading: "#384551"
  night-ground: "#232333"
  night-paper: "#2b2c40"
  night-divider: "#4e4f6c"
typography:
  display:
    fontFamily: "Public Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "40px"
    fontWeight: 700
    lineHeight: 1.1
    letterSpacing: "-0.022em"
  headline:
    fontFamily: "Public Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "24px"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "-0.015em"
  section:
    fontFamily: "Public Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "34px"
    fontWeight: 700
    lineHeight: 1.06
    letterSpacing: "-0.025em"
  section-compact:
    fontFamily: "Public Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "26px"
    fontWeight: 700
    lineHeight: 1.06
    letterSpacing: "-0.025em"
  title:
    fontFamily: "Public Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "20px"
    fontWeight: 600
    lineHeight: 1.25
  control:
    fontFamily: "Public Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 600
    lineHeight: 1
  wordmark:
    fontFamily: "Public Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "17px"
    fontWeight: 700
    lineHeight: 1
    letterSpacing: "-0.02em"
  figure:
    fontFamily: "Public Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "21px"
    fontWeight: 700
    lineHeight: 1
    fontFeature: "tnum 1"
  body:
    fontFamily: "Public Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.47
  label:
    fontFamily: "Public Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.4
  badge-sm:
    fontFamily: "Public Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "11.5px"
    fontWeight: 500
    lineHeight: 1
  small:
    fontFamily: "Public Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "12.5px"
    fontWeight: 400
    lineHeight: 1.44
rounded:
  check: "3px"
  control: "4px"
  card: "6px"
  panel: "8px"
  pill: "9999px"
spacing:
  cardPadding: "20px"
  cardGap: "20px"
  rowPadding: "14px 20px"
  sectionGap: "56px"
components:
  button-primary:
    backgroundColor: "{colors.indigo-500}"
    textColor: "#ffffff"
    rounded: "{rounded.card}"
    padding: "0 24px"
    height: "44px"
    typography: "{typography.label}"
    boxShadow: "0 2px 6px 0 rgba(34, 48, 62, 0.08)"
  button-secondary:
    backgroundColor: "{colors.paper}"
    textColor: "#566069"
    borderColor: "#d3d6da"
    rounded: "{rounded.card}"
    padding: "0 24px"
    height: "44px"
  card:
    backgroundColor: "{colors.paper}"
    rounded: "{rounded.card}"
    padding: "{spacing.cardPadding}"
    boxShadow: "0 3px 8px 0 rgba(34, 48, 62, 0.1)"
    borderWidth: "0"
  badge-free:
    backgroundColor: "{colors.free-green-50}"
    textColor: "#106c32"
    rounded: "{rounded.pill}"
    padding: "4px 10px"
    typography: "{typography.small}"
  badge-due:
    backgroundColor: "{colors.due-amber-50}"
    textColor: "#934f04"
    rounded: "{rounded.pill}"
    padding: "4px 10px"
  badge-overdue:
    backgroundColor: "{colors.overdue-red-50}"
    textColor: "#991a1a"
    rounded: "{rounded.pill}"
    padding: "4px 10px"
  badge-out-of-play:
    backgroundColor: "transparent"
    textColor: "{colors.muted}"
    rounded: "{rounded.pill}"
    padding: "4px 10px"
  input-text:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.heading}"
    borderColor: "#d3d6da"
    rounded: "{rounded.card}"
    padding: "8px 12px"
    height: "40px"
    typography: "{typography.body}"
  nav-item-inactive:
    backgroundColor: "transparent"
    textColor: "{colors.body}"
    rounded: "{rounded.card}"
    padding: "10px 12px"
  nav-item-active:
    backgroundColor: "{colors.indigo-500}"
    textColor: "#ffffff"
    rounded: "{rounded.card}"
    padding: "10px 12px"
    boxShadow: "0 2px 6px 0 rgba(90, 95, 224, 0.35)"
  stat-tile:
    backgroundColor: "{colors.paper}"
    rounded: "{rounded.card}"
    padding: "16px 20px"
    boxShadow: "0 3px 8px 0 rgba(34, 48, 62, 0.1)"
  progress-bar:
    backgroundColor: "#e4e6e8"
    height: "6px"
    rounded: "{rounded.pill}"
  table-header-cell:
    textColor: "{colors.muted}"
    typography: "{typography.small}"
    padding: "10px 16px"
---

# Design System: Ascendry

> **Replaced, not inherited.** Ascendry was built on Inventium, an F&B stock
> chassis, and for a while it wore Inventium's clothes: hairline rules, tracked
> mono eyebrows, 64px figures, and every screen framed as a numbered form.
> Read back, it looked like a printed record of a system rather than the
> system — "more like a newspaper than a platform", in the owner's words. This
> document describes what replaced it. The product truth did not change: the
> position ledger, the event ledger, the cents-and-đồng rule and the
> provenance rules below are the same ones, carried across intact.

## Overview

Ascendry is a console. The reader is a rental operator in a Vietnamese city who
wants to know, in one glance, what is out, what is late, and where it is. That
is a working screen, so the design is judged on scanability before expression:
the arrangement is the one this category already uses — a white menu, a row of
counts, and a card where a list sits beside a map — executed at a level the
category usually does not reach.

The world contributes four things and nothing else: **type, palette, density,
and one signature move.** It never supplies the layout, the navigation model,
or the controls. Buttons are buttons, tables sort by their headers, and the
menu reads as a menu.

**The signature move is the console pairing:** a ranked list of what is out,
each row carrying its own progress against its due time and the age of its last
fix, set directly beside the map those rows are plotted on — inside one card,
so comparing a row against a pin never crosses a gap between containers.

**The physical scene decides light before anything else does.** These screens
are read at a shop counter in tropical daylight, and on a courier's phone
outdoors. A dark ground in that light is a mirror. Light is the default and
dark is a supported theme, never the reverse.

## Colors

### Primary

`#5a5fe0` indigo. It carries the active menu item, primary buttons, links, and
the step a rental is standing on right now. It is the only hue that appears at
full strength in the chrome, which is what makes "where am I" answerable before
anything is read.

### Semantic

Four states, and they mean the same thing on every surface:

| Colour | Hex | Means |
|---|---|---|
| Green | `#16a34a` | Free to rent, returned, settled |
| Amber | `#d97706` | Due soon, expiring, look before it bites |
| Red | `#dc2626` | Overdue, declined, destructive |
| Grey | `#8592a3` | Out of play — retired, closed, cancelled |

Orange `#e35d0c` is a live reading: the fix that just landed, the machine
moving now. Cyan `#0891b2` is informational and the second series on a chart.

### Neutral

`#f5f5f9` is the page. `#ffffff` is paper. `#e4e6e8` is the only divider.
`#384551` is a heading, `#646e78` is body text, `#8592a3` is a label. In dark,
the page is `#232333`, paper is `#2b2c40`, the divider is `#4e4f6c`.

### Named Rules

**The Contrast Rule.** Semantic colours are chosen to carry text, not only
fills. The template this console's craft level came from uses `#71dd37` for
success, which lands near 1.8:1 on white and cannot be read as a status label.
Same role, same brightness character, a value that works.

**The Ring-Fence Rule.** In a palette this saturated, colour stops meaning
anything the moment it is decorative. Indigo means *you can act on this*; a
disabled control loses it entirely. The four semantic hues mean state and are
never borrowed for emphasis.

**The Off, Not Alarmed Rule.** A retired machine or a closed station is grey
**and** desaturated — the pair, not the hue alone, because in dark mode that
grey is also ordinary secondary text. A machine stuck in maintenance that the
forecast is counting on is not "off": it is a problem, and it stays red.

## Typography

**One face does every job.** Public Sans, self-hosted as a variable woff2,
weights 100–900. It carries real tabular figures (`tnum`), so a column of money
or odometers aligns without a second family.

There is no mono face. The previous system set every label, button and nav link
in Chivo Mono, which is the single most reliable way to make a working screen
read as a printed page: it turns headings into captions and sets ordinary words
in a voice reserved for measurement. `font-mono` still resolves — about seventy
call sites used it to line figures up — but it now maps to Public Sans and
carries `tnum`, so the alignment survived and the costume did not.

### Hierarchy

| Role | Size | Weight |
|---|---|---|
| Display | 40px | 700 |
| Headline | 24px | 600 |
| Section (desktop) | 34px | 700 |
| Section (mobile) | 26px | 700 |
| Title | 20px | 600 |
| Control | 14px | 600 |
| Figure | 21px | 700, tabular |
| Body | 15px | 400 |
| Label | 13px | 400 |
| Small | 12.5px | 400 |

### Named Rules

**No eyebrows.** Nothing sits above a heading as a tracked kicker. The heading
carries its own weight. This is the rule the old system broke on every panel.

**Figures are tabular, always.** Any number that sits in a column, or that
changes while someone is looking at it, carries `tnum`.

## Layout

A 260px white menu, a floating top bar, and a work area on `#f5f5f9` at 20px
padding with 20px between cards. Content is capped at the 2xl breakpoint.

### Named Rules

**One container.** Cards are the only container, and they do not nest. A screen
that needs a second level of grouping uses a divider inside one card.

## Elevation & Depth

One soft shadow with a real offset: `0 3px 8px 0 rgba(34, 48, 62, 0.1)`.

### Named Rules

**Never bordered and shadowed at once.** A card that is outlined *and* lifted
reads as two boxes stacked. Paper lifts; it does not also draw its own edge.

## Shapes

6px on a card, 4px on a control, 3px on a checkbox and on a focus outline's own
corner, a pill on a badge, a circle on an avatar.

## Components

### Buttons

44px tall, 6px radius, 600 weight at 14px. Primary is filled indigo with the
small shadow. Secondary is white with a `#d3d6da` border.

### Badges

A pill with a tinted wash of its own colour at 12.5px, sentence case. Never
uppercase, never tracked: a row of tracked caps reads as running text rather
than as state.

### Cards

White, 6px, one shadow, no border, 20px padding. The header is a real heading
with an optional control on its right, and no rule beneath it.

### Inputs

40px, 6px radius, `#d3d6da` border. Focus takes an indigo border plus a 3px
indigo ring; the outline is never simply removed.

### Navigation

The menu is white paper like the cards beside it. The active item is a filled
indigo pill carrying a shadow of its own colour. Everything else is quiet grey.

### Tables

A 12.5px muted header, 15px rows, `#e4e6e8` dividers, figures right-aligned and
tabular.

### The Console Pairing (signature)

The ranked list beside the map, in one card. The list is ordered by when a
machine is due back — soonest first — so the row that needs somebody is the row
at the top. Each row carries a progress bar whose colour is its state, and the
age and source of its last fix underneath. Never alphabetical.

## Do's and Don'ts

### Do:

- Rank by what is urgent, not by name.
- Say how old a reading is, and where it came from, next to the reading.
- Keep the four state colours meaning exactly one thing each.
- Draw icons. One stroke weight, from `src/icons` or authored SVG.
- Theme the surfaces you did not draw: selection, caret, scrollbars, focus ring.

### Don't:

- Put a kicker above a heading.
- Use mono to mean "technical".
- Outline and shadow the same element.
- Nest a card inside a card.
- Pick dark because the category does. These screens are read in sunlight.
- Draw a position without its source and its age.
- Print a đồng figure without the rate and the date that rate was true.
