/**
 * The plans and features, as plain data.
 *
 * Deliberately free of any server import, because both sides of the app need
 * it: `src/lib/entitlements.ts` resolves entitlements with Clerk's `has()` on
 * the server, and the subscription screen's client half has to know whether to
 * mount a pricing table at all. Keeping the slugs here means there is still one
 * place they are written — a second list would eventually offer a plan nobody
 * can buy.
 */

/**
 * The plans, cheapest first. Slugs match Clerk → Billing → **Organization** plans.
 *
 * ## The amounts are in US cents, and that is not a formatting choice
 *
 * Clerk Billing settles in **US dollars only** — a plan cannot be priced in
 * đồng. So the charged amount is `monthlyCents`, and every ₫ figure on the
 * pricing page is a conversion of it at the rate in
 * `NEXT_PUBLIC_USD_VND_RATE`, printed with the date that rate was true. That is
 * the same rule the rest of the product already follows for rental prices (see
 * `src/lib/currency.ts`): one stored currency, the other shown with its
 * provenance. Pricing is simply the first place a customer reads it.
 *
 * The cents were chosen so the đồng headline lands on a round number rather
 * than the other way round: ₫390,000 and ₫590,000 are what an operator is
 * quoted, $15.16 and $22.93 are what their card is debited.
 *
 * `annualMonthlyCents` is the monthly equivalent when billed yearly — ten
 * months' money for twelve months' service, which is the discount the rate
 * sheet has always described.
 */
export const PLANS = [
  {
    slug: 'starter',
    name: 'Starter',
    note: 'One station, one person.',
    monthlyCents: 0,
    annualMonthlyCents: 0,
  },
  {
    slug: 'growth',
    name: 'Growth',
    note: 'Several stations, staff and couriers.',
    monthlyCents: 1516,
    annualMonthlyCents: 1263,
  },
  {
    slug: 'fleet',
    name: 'Fleet',
    note: 'Partners, planning and the ingest feed.',
    monthlyCents: 2293,
    annualMonthlyCents: 1911,
  },
] as const;

export type PlanSlug = (typeof PLANS)[number]['slug'];

/**
 * What `has()` is asked, which is not the slug.
 *
 * These are organization plans, and Clerk namespaces an organization-side plan
 * check with `org:`. Writing it here once means a screen cannot ask
 * `has({ plan: 'growth' })` — which answers `false` on every plan, forever, and
 * looks exactly like an operator who has not paid.
 */
export function planCheck(slug: PlanSlug): `org:${PlanSlug}` {
  return `org:${slug}`;
}

/**
 * Features gated by plan, as slugs defined in the Clerk dashboard.
 *
 * Gated by **feature** and not by plan, so re-packaging the plans later is a
 * dashboard change rather than a code change. `has({ plan })` is reserved for
 * the one question that really is about the tier — which plan is this.
 */
export const FEATURES = {
  partnerChannel: 'partner_channel',
  capacityPlanning: 'capacity_planning',
  positionIngest: 'position_ingest',
  documentStorage: 'document_storage',
} as const;

export type FeatureKey = keyof typeof FEATURES;

/**
 * Whether this deployment charges at all.
 *
 * Reads a `NEXT_PUBLIC_` variable so the same function answers the same way in
 * the browser and on the server. A gate that disagreed with itself across that
 * boundary would hide a pricing table from a paying operator, or show one on a
 * deployment that cannot take money.
 */
export function billingEnabled(): boolean {
  return process.env.NEXT_PUBLIC_CLERK_BILLING_ENABLED === 'true';
}
