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

/** The plans, cheapest first. Slugs must match Clerk Dashboard → Billing → Plans. */
export const PLANS = [
  { slug: 'starter', name: 'Starter', note: 'One station, one person.' },
  { slug: 'growth', name: 'Growth', note: 'Several stations, staff and couriers.' },
  { slug: 'fleet', name: 'Fleet', note: 'Partners, planning and the ingest feed.' },
] as const;

export type PlanSlug = (typeof PLANS)[number]['slug'];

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
