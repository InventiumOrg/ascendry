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
 * against what the application enforces — but they are authored as copy now,
 * under `pricing.plans.<key>.limits` in `messages/*.json`, because a bound is a
 * phrase a reader reads ("Up to 10", "Full + archive") and not a number.
 *
 * **No string this file still holds reaches a reader.** Every key below names
 * an entry under the `pricing` namespace of `messages/en.json` and
 * `messages/vi.json`; the components resolve them with `next-intl`. What stays
 * here is the structure — which rows exist, in what order, and which cell is a
 * mark, an absence or a measure.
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

/**
 * State words on this surface. The fills come from the same four signals.
 *
 * shortcut: nothing imports this table, so no reader sees these words and they
 * are left in English rather than translated. Move them into
 * `pricing.planState` the moment a surface renders one.
 */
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
  | { kind: 'measure'; key: MeasureKey }
  /** Does not exist in the product yet, and says so. */
  | { kind: 'absent'; key: MeasureKey };

/** A key under `pricing.inclusions.measures`. */
type MeasureKey =
  | 'oneStation'
  | 'days90'
  | 'full'
  | 'fullArchive'
  | 'notWired'
  | 'two'
  | 'upTo25'
  | 'unlimited'
  | 'bestEffort'
  | 'oneBusinessDay'
  | 'fourHours';

const yes: Cell = { kind: 'yes' };
const no: Cell = { kind: 'no' };
const m = (key: MeasureKey): Cell => ({ kind: 'measure', key });
const absent = (key: MeasureKey): Cell => ({ kind: 'absent', key });

export type Plan = {
  /** Must match a slug in `src/lib/plans.ts`, and a key under `pricing.plans`. */
  key: 'starter' | 'growth' | 'fleet';
  /** The plan's own name. A proper noun on both sides of the language switch. */
  name: string;
  /** Monthly amount in đồng: a conversion of `usdCents`, not a price of its own. */
  monthly: number | null;
  /** Amount per station per year when billed yearly, in đồng. */
  yearly: number | null;
  /** What Clerk charges each month, in US cents. The contractual figure. */
  usdCents: number;
  /** What Clerk charges each month when billed yearly, in US cents. */
  annualUsdCents: number;
  href: string;
};

/** The four governing limits, in reading order. Keys under `pricing.limits`. */
export const LIMIT_KEYS = ['stations', 'machines', 'people', 'history'] as const;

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
    href: '/sign-up?plan=starter',
  },
  {
    key: 'growth',
    name: 'Growth',
    monthly: quotedDong(growth.monthlyCents),
    yearly: quotedDong(growth.monthlyCents) * YEARLY_MONTHS,
    usdCents: growth.monthlyCents,
    annualUsdCents: growth.annualMonthlyCents,
    href: '/sign-up?plan=growth',
  },
  {
    key: 'fleet',
    name: 'Fleet',
    monthly: quotedDong(fleet.monthlyCents),
    yearly: quotedDong(fleet.monthlyCents) * YEARLY_MONTHS,
    usdCents: fleet.monthlyCents,
    annualUsdCents: fleet.annualMonthlyCents,
    href: '/sign-up?plan=fleet',
  },
];

/**
 * The field strip under the charges. Keys under `pricing.rateFields`.
 *
 * Both currencies are named there, in the order they are true in: the card is
 * debited in dollars and the đồng figure is the reading of that. Printing only
 * ₫ would be the page quietly promising a settlement currency Clerk does not
 * support.
 */
export const RATE_FIELD_KEYS = [
  'chargedIn',
  'chargedPer',
  'effective',
  'trial',
  'card',
] as const;

/** Groups of the inclusion schedule. Order is the reading order. */
export type InclusionGroup = {
  /** A key under `pricing.inclusions.groups`. */
  group: string;
  /** Each row's `id` is a key under `pricing.inclusions.rows`. */
  rows: { id: string; free: Cell; business: Cell; enterprise: Cell }[];
};

export const INCLUSIONS: InclusionGroup[] = [
  {
    group: 'fleet',
    rows: [
      { id: 'positionLedger', free: yes, business: yes, enterprise: yes },
      { id: 'mapProvenance', free: yes, business: yes, enterprise: yes },
      { id: 'magnetIngest', free: no, business: m('oneStation'), enterprise: yes },
      { id: 'maintenanceHorizon', free: yes, business: yes, enterprise: yes },
      {
        id: 'historyKept',
        free: m('days90'),
        business: m('full'),
        enterprise: m('fullArchive'),
      },
    ],
  },
  {
    group: 'rentals',
    rows: [
      { id: 'rentalLedger', free: yes, business: yes, enterprise: yes },
      { id: 'bothFlows', free: yes, business: yes, enterprise: yes },
      { id: 'delivery', free: no, business: yes, enterprise: yes },
      { id: 'idStorage', free: no, business: yes, enterprise: yes },
      {
        id: 'renterPayments',
        free: absent('notWired'),
        business: absent('notWired'),
        enterprise: absent('notWired'),
      },
    ],
  },
  {
    group: 'planning',
    rows: [
      { id: 'utilisation', free: yes, business: yes, enterprise: yes },
      { id: 'forecast', free: no, business: yes, enterprise: yes },
      { id: 'rebalancing', free: no, business: no, enterprise: yes },
      { id: 'partners', free: no, business: no, enterprise: yes },
    ],
  },
  {
    group: 'people',
    rows: [
      { id: 'roles', free: yes, business: yes, enterprise: yes },
      { id: 'seats', free: m('two'), business: m('upTo25'), enterprise: m('unlimited') },
      { id: 'sso', free: no, business: no, enterprise: yes },
      {
        id: 'support',
        free: m('bestEffort'),
        business: m('oneBusinessDay'),
        enterprise: m('fourHours'),
      },
      { id: 'selfHost', free: no, business: no, enterprise: yes },
      { id: 'export', free: yes, business: yes, enterprise: yes },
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

/** The summary bar under the capacity plot, read off the same series. */
export const CAPACITY_TOTAL_KEYS = [
  'included',
  'recorded',
  'firstCrossing',
  'charged',
] as const;

/** Rows of NB-01. The `n` is printed; the rest are keys under `pricing.notClaimed.rows`. */
export const NOT_CLAIMED_PRICING = [
  { n: '1', id: 'dong' },
  { n: '1b', id: 'limits' },
  { n: '2', id: 'subscriptions' },
  { n: '3', id: 'renterPayments' },
  { n: '4', id: 'estimates' },
  { n: '5', id: 'customers' },
];

/** Keys under `pricing.questions.items`, in reading order. */
export const QUESTION_KEYS = [
  'crossBound',
  'starterTrial',
  'unevenDollars',
  'perPersonOrStation',
  'customerPayments',
  'dataOut',
  'selfHost',
] as const;
