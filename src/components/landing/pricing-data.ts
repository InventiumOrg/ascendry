/**
 * ============================================================================
 * THE RATE SCHEDULE — the amounts are real and Clerk Billing charges them
 * ============================================================================
 *
 * The amounts are no longer authored here. They are derived from
 * `src/lib/plans.ts`, whose `monthlyCents` are the figures Clerk Billing
 * actually charges, so this page cannot drift from the checkout drawer. A
 * number on a rate sheet that differs from the one on the card statement is the
 * single worst defect a pricing page can carry.
 *
 * **The direction of the conversion changed, and that is the point.** These
 * amounts used to be authored in đồng with dollars derived, on the reasoning
 * that a published price is a number somebody chose rather than recorded money.
 * It is recorded money now: Clerk settles in **US dollars only** and cannot
 * price a plan in đồng. So dollars are the charged fact and every ₫ figure here
 * is a conversion of one, rounded to the nearest thousand đồng the way a quoted
 * price is, and shown with the rate and the date that rate was true — the rule
 * `src/lib/currency.ts` already applies everywhere else in the product.
 *
 * The included **limits** are still authored, and still the thing to check
 * against what the application enforces.
 *
 * **The plan keys are not samples.** They are the slugs in
 * `src/lib/plans.ts`, which are the slugs Clerk Billing is configured with — as
 * organization plans, so a check asks `org:<slug>`. A plan named here that does
 * not exist there is a page offering something nobody can buy, so the three
 * names move together or not at all.
 *
 * What is also NOT a sample: the capacity-envelope idea. A plan is a par band —
 * the included allowance is the envelope, and crossing it is a breach you can
 * see coming. That is the product's own encoding applied to its commercial
 * terms, and it should survive any repricing.
 */

import { configuredRateSync } from '@/lib/exchange-rate';
import { PLANS as BILLING_PLANS } from '@/lib/plans';

/** State words on this surface. The fills come from the same four signals. */
export type PlanState = 'included' | 'at-bound' | 'above-plan' | 'not-built';

export const PLAN_STATE_LABEL: Record<PlanState, string> = {
  included: 'Included',
  'at-bound': 'At bound',
  'above-plan': 'Above plan',
  'not-built': 'Not built yet',
};

export type Cell =
  /** Included, drawn as a filled mark. */
  | { kind: 'yes' }
  /** Not included on this plan, drawn as an em-dash. */
  | { kind: 'no' }
  /** A measured limit: a figure, a count, a retention window. */
  | { kind: 'measure'; v: string }
  /** Does not exist in the product yet, and says so. */
  | { kind: 'absent'; v: string };

const yes: Cell = { kind: 'yes' };
const no: Cell = { kind: 'no' };
const m = (v: string): Cell => ({ kind: 'measure', v });
const absent = (v: string): Cell => ({ kind: 'absent', v });

export type Plan = {
  /** Must match a slug in `src/lib/plans.ts`. */
  key: 'starter' | 'growth' | 'fleet';
  name: string;
  /** Monthly amount in đồng: a conversion of `usdCents`, not a price of its own. */
  monthly: number | null;
  /** Amount per station per year when billed yearly, in đồng. */
  yearly: number | null;
  /** What Clerk charges each month, in US cents. The contractual figure. */
  usdCents: number;
  /** What Clerk charges each month when billed yearly, in US cents. */
  annualUsdCents: number;
  /** One line: who this plan is for. Not a slogan. */
  who: string;
  /** The four governing limits, read as a strip of measures. */
  limits: [string, string][];
  cta: { label: string; href: string };
  /** The second door under the primary action. */
  aside: string;
};

/**
 * The đồng a plan is quoted in, converted from the dollars it is charged in.
 *
 * Rounded to the nearest thousand đồng, because that is how a price is quoted
 * in this market — nobody advertises ₫389,999. The cents in `plans.ts` were
 * picked so this rounding lands on the intended figure rather than near it:
 * 1516¢ reads ₫390,000 and 2293¢ reads ₫590,000 at the configured rate.
 */
const RATE = configuredRateSync();

function quotedDong(cents: number): number {
  return Math.round((cents / 100) * RATE.vndPerUsd / 1_000) * 1_000;
}

/** Ten months' money for twelve months' service, which is the yearly discount. */
const YEARLY_MONTHS = 10;

const starter = BILLING_PLANS[0];
const growth = BILLING_PLANS[1];
const fleet = BILLING_PLANS[2];

/** The amounts charged per station. Dollars are the fact; đồng is the reading. */
export const PLANS: Plan[] = [
  {
    key: 'starter',
    name: 'Starter',
    monthly: 0,
    yearly: 0,
    usdCents: starter.monthlyCents,
    annualUsdCents: starter.annualMonthlyCents,
    who: 'One station, one person, the whole ledger. No card, no trial clock.',
    limits: [
      ['Stations', '1'],
      ['Machines', '15'],
      ['People', '2'],
      ['History kept', '90 days'],
    ],
    cta: { label: 'Create account', href: '/sign-up?plan=starter' },
    aside: 'Free for as long as you stay inside those four bounds.',
  },
  {
    key: 'growth',
    name: 'Growth',
    monthly: quotedDong(growth.monthlyCents),
    yearly: quotedDong(growth.monthlyCents) * YEARLY_MONTHS,
    usdCents: growth.monthlyCents,
    annualUsdCents: growth.annualMonthlyCents,
    who: 'Several stations, staff on a counter, and riders delivering to customers.',
    limits: [
      ['Stations', 'Up to 10'],
      ['Machines', 'Unlimited'],
      ['People', 'Up to 25'],
      ['History kept', 'Full'],
    ],
    cta: { label: 'Create account', href: '/sign-up?plan=growth' },
    aside: 'Charged per station. Open or close one and the next period follows it.',
  },
  {
    key: 'fleet',
    name: 'Fleet',
    monthly: quotedDong(fleet.monthlyCents),
    yearly: quotedDong(fleet.monthlyCents) * YEARLY_MONTHS,
    usdCents: fleet.monthlyCents,
    annualUsdCents: fleet.annualMonthlyCents,
    who: 'Operators running the partner channel, capacity planning and a live tag feed.',
    limits: [
      ['Stations', 'Unlimited'],
      ['Machines', 'Unlimited'],
      ['People', 'Unlimited'],
      ['History kept', 'Full + archive'],
    ],
    cta: { label: 'Create account', href: '/sign-up?plan=fleet' },
    aside: 'Charged per station, the same as Growth. Everything in the schedule is included.',
  },
];

export const RATE_FIELDS: [string, string][] = [
  // Both currencies are named, in the order they are true in: the card is
  // debited in dollars and the đồng figure is the reading of that. Printing
  // only ₫ would be the page quietly promising a settlement currency Clerk
  // does not support.
  ['Charged in', 'US$ — ₫ shown at rate'],
  ['Charged per', 'Station'],
  ['Effective', 'In force'],
  ['Trial', 'None — Starter is the trial'],
  ['Card required', 'Only above Starter'],
];

/** Groups of the inclusion schedule. Order is the reading order. */
export type InclusionGroup = {
  group: string;
  rows: { label: string; detail: string; free: Cell; business: Cell; enterprise: Cell }[];
};

export const INCLUSIONS: InclusionGroup[] = [
  {
    group: 'Fleet and position',
    rows: [
      {
        label: 'Append-only position ledger',
        detail: 'a machine’s location is never a stored column; it is the latest row',
        free: yes,
        business: yes,
        enterprise: yes,
      },
      {
        label: 'Map with provenance on every pin',
        detail: 'each pin says how the position was obtained and how old it is',
        free: yes,
        business: yes,
        enterprise: yes,
      },
      {
        label: 'Magnet-tag ingest',
        detail: 'tags report to the ledger instead of staff entering positions',
        free: no,
        business: m('1 station'),
        enterprise: yes,
      },
      {
        label: 'Maintenance and downtime horizon',
        detail: 'due by date or distance, plus registration and insurance expiry',
        free: yes,
        business: yes,
        enterprise: yes,
      },
      {
        label: 'Position history kept',
        detail: 'how far back a machine’s trace can be read',
        free: m('90 days'),
        business: m('Full'),
        enterprise: m('Full + archive'),
      },
    ],
  },
  {
    group: 'Rentals and money',
    rows: [
      {
        label: 'Append-only rental event ledger',
        detail: 'the status is the fold of the events, not a field somebody set',
        free: yes,
        business: yes,
        enterprise: yes,
      },
      {
        label: 'Both rental flows',
        detail: 'pre-paid online with verified uploads, or paper at the counter',
        free: yes,
        business: yes,
        enterprise: yes,
      },
      {
        label: 'Delivery zones and courier jobs',
        detail: 'free near the station, priced beyond it — a row, not a code branch',
        free: no,
        business: yes,
        enterprise: yes,
      },
      {
        label: 'Encrypted ID and licence storage',
        detail: 'only the last four digits are kept; images expire on a schedule',
        free: no,
        business: yes,
        enterprise: yes,
      },
      {
        label: 'Renter payments taken online',
        detail: 'the schema holds an online method; no processor is wired yet',
        free: absent('Not wired yet'),
        business: absent('Not wired yet'),
        enterprise: absent('Not wired yet'),
      },
    ],
  },
  {
    group: 'Planning and partners',
    rows: [
      {
        label: 'Utilisation and idle fleet',
        detail: 'hours rented against the hours each machine was available',
        free: yes,
        business: yes,
        enterprise: yes,
      },
      {
        label: 'Demand forecast against supply',
        detail: 'trailing same-weekday mean, with the weeks behind it printed',
        free: no,
        business: yes,
        enterprise: yes,
      },
      {
        label: 'Rebalancing worklist',
        detail: 'what to move, with the arithmetic that suggested it',
        free: no,
        business: no,
        enterprise: yes,
      },
      {
        label: 'Partner channel',
        detail: 'hotels and homestays book for a guest and see only their referrals',
        free: no,
        business: no,
        enterprise: yes,
      },
    ],
  },
  {
    group: 'People and service',
    rows: [
      {
        label: 'Roles and station scoping',
        detail: 'five roles, enforced in the queries rather than in the screens',
        free: yes,
        business: yes,
        enterprise: yes,
      },
      {
        label: 'People who can sign in',
        detail: 'admins, counter staff, riders and partner contacts',
        free: m('2'),
        business: m('Up to 25'),
        enterprise: m('Unlimited'),
      },
      {
        label: 'Single sign-on',
        detail: 'your own identity provider, through Clerk',
        free: no,
        business: no,
        enterprise: yes,
      },
      {
        label: 'Support answered within',
        detail: 'working hours, Asia/Ho_Chi_Minh',
        free: m('Best effort'),
        business: m('1 business day'),
        enterprise: m('4 hours'),
      },
      {
        label: 'Run it on your own infrastructure',
        detail: 'the app and its Postgres database, your servers',
        free: no,
        business: no,
        enterprise: yes,
      },
      {
        label: 'Your data out, whole, any time',
        detail: 'both ledgers export as they are stored, one row per event',
        free: yes,
        business: yes,
        enterprise: yes,
      },
    ],
  },
];

/**
 * The capacity envelope: twelve months of recorded events at one sample
 * operator against the allowance included on Growth. The reading crosses in
 * month eleven — which is the point of drawing it rather than listing it.
 */
export const CAPACITY_MONTHS = [
  2_400, 2_720, 3_050, 3_380, 3_620, 4_010, 4_290, 4_680, 5_120, 5_540, 6_220, 6_900,
].map((v, i) => ({ t: `m${i + 1}`, v }));

export const CAPACITY_BAND = { min: 0, max: 6_000 };

export const CAPACITY_READOUT = {
  now: '6,900',
  unit: 'readings',
  bound: '6,000 readings / month',
  crossing: 'Month 11 · 220 readings over',
  ceiling: 'Included · 6,000 / month',
};

/** The summary bar under the capacity plot, read off the same series. */
export const CAPACITY_TOTALS: [string, string][] = [
  ['Included on Growth', '6,000 / mo'],
  ['Recorded in month 12', '6,900'],
  ['First crossing', 'Month 11'],
  ['Charged for crossing', '₫0'],
];

export const NOT_CLAIMED_PRICING = [
  {
    n: '1',
    subject: 'The đồng figures',
    answer: 'A conversion',
    note: 'Clerk settles in US dollars only; ₫ is the dollar amount at the rate named above',
  },
  {
    n: '1b',
    subject: 'The included limits',
    answer: 'Authored',
    note: 'the amounts come from Clerk; the four bounds per plan are still written by hand here',
  },
  {
    n: '2',
    subject: 'Operator subscriptions',
    answer: 'Clerk Billing',
    note: 'checkout and cards are handled by Clerk; Ascendry stores no subscription of its own',
  },
  {
    n: '3',
    subject: 'Renter payments online',
    answer: 'Not wired',
    note: 'the payments ledger holds an online method, but no processor is connected to it',
  },
  {
    n: '4',
    subject: 'Estimate requests',
    answer: 'No inbox yet',
    note: 'the Fleet button opens sign-up; nothing reads the plan it carries yet',
  },
  {
    n: '5',
    subject: 'Customers, logos, case studies',
    answer: 'None',
    note: 'this product has none, so this page shows none',
  },
];

export const QUESTIONS: [string, string][] = [
  [
    'What happens when I cross a bound?',
    'You see it on the trace before it matters, and the surface says which bound you crossed. Nothing is cut off and nothing is charged without you choosing the next plan.',
  ],
  [
    'Is Starter a trial?',
    'No. It has no clock on it. It is bounded instead: one station, fifteen machines, two people, ninety days of history.',
  ],
  [
    'Why does the dollar amount look uneven?',
    'Because the đồng amount is the round one. Clerk settles in US dollars only, so ₫390,000 is charged as $15.16 at the rate printed on this sheet — the quote is round in the currency you read it in, not in the one the card is debited in.',
  ],
  [
    'Do I pay per person or per station?',
    'Per station. People are bounded per plan, but the amount follows the number of places you trade from.',
  ],
  [
    'Do my customers pay through Ascendry?',
    'Not yet. Ascendry records what you took and what is still owed; no card is processed for a renter anywhere in the product. Your own subscription is a different thing, and that goes through Clerk.',
  ],
  [
    'Can I take my data out?',
    'Yes, on every plan including Starter. Both ledgers export as they are stored, one row per event, because that is the only honest shape they have.',
  ],
  [
    'Can I run it myself?',
    'On Fleet. The app and its Postgres database are a single deployment, so your own infrastructure is a real option rather than a promise.',
  ],
];
