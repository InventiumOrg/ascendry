import 'server-only';

/**
 * What an operator's subscription lets them do.
 *
 * Subscriptions are **Clerk Billing**, not tables of ours. A tenant's plan and
 * its features are read with `has()` off the session; duplicating them in
 * Postgres would create two answers to one question and a reconciliation job to
 * keep them agreeing.
 *
 * Ascendry bills the **organization**, not the owner's personal account. An
 * operator's plan belongs to the business: on user plans it was attached to
 * whoever signed up first, so when that person left the company the
 * subscription left with them and there was no transfer. `<PricingTable />`
 * therefore takes `for="organization"`, and a plan check is asked as
 * `org:<slug>` — see `planCheck`, which is the only place that prefix is
 * written. Asking `has({ plan: 'growth' })` answers `false` forever and looks
 * identical to an operator who has not paid.
 *
 * Clerk settles in **US dollars only**, so the amounts in `plans.ts` are cents
 * and the đồng figures on the rate sheet are conversions carrying the rate and
 * the date it was true — the same discipline `src/lib/currency.ts` applies to
 * every other price in the product.
 *
 * The plans and feature slugs themselves live in `src/lib/plans.ts`, which has
 * no server import, because the subscription screen's client half needs them
 * too. They are re-exported here so a server caller has one place to import
 * from.
 *
 * ## The failure mode this file exists to prevent
 *
 * When Billing is not enabled on an instance, every `has({ plan })` and
 * `has({ feature })` answers `false`. Gate the application on those answers
 * naively and a deployment with Billing switched off locks every operator out
 * of their own fleet — including the developer who has not set it up yet, and
 * including a production instance the day somebody toggles Billing while
 * debugging something else.
 *
 * So: **when billing is not configured, everything is allowed.** The gate is
 * opt-in, announced by `NEXT_PUBLIC_CLERK_BILLING_ENABLED`, and its absence
 * means "this deployment does not charge", not "this deployment refuses".
 */

import { auth } from '@clerk/nextjs/server';

import {
  FEATURES,
  PLANS,
  billingEnabled,
  planCheck,
  type FeatureKey,
  type PlanSlug,
} from './plans';

export { FEATURES, PLANS, billingEnabled };
export type { FeatureKey, PlanSlug };

/**
 * Whether the signed-in operator is entitled to a feature.
 *
 * Returns `true` when billing is off, for the reason at the top of this file.
 */
export async function entitled(feature: FeatureKey): Promise<boolean> {
  if (!billingEnabled()) return true;
  const { has } = await auth();
  if (!has) return true;
  return has({ feature: FEATURES[feature] });
}

/**
 * Which plan the operator is on, for the account screen to name.
 *
 * A plan's `name` is the name it carries in the Clerk dashboard, so it is
 * returned as written and not translated: the operator is reading the same word
 * on their invoice. The three states that are *not* a plan have no name in
 * Clerk to borrow, so they come back as `reason` and the screen words them in
 * the reader's language rather than this module inventing an English sentence.
 */
export async function currentPlan(): Promise<{
  slug: PlanSlug | null;
  name: string | null;
  reason: 'unbilled' | 'unknown' | 'free' | null;
}> {
  if (!billingEnabled()) {
    return { slug: null, name: null, reason: 'unbilled' };
  }

  const { has } = await auth();
  if (!has) return { slug: null, name: null, reason: 'unknown' };

  // Richest first: a tenant on Fleet also satisfies the cheaper plans' checks.
  for (const plan of [...PLANS].reverse()) {
    if (has({ plan: planCheck(plan.slug) })) {
      return { slug: plan.slug, name: plan.name, reason: null };
    }
  }
  return { slug: null, name: null, reason: 'free' };
}

/** Every entitlement at once, so a screen resolves them in one pass. */
export async function entitlements(): Promise<Record<FeatureKey, boolean>> {
  const keys = Object.keys(FEATURES) as FeatureKey[];
  if (!billingEnabled()) {
    return Object.fromEntries(keys.map((k) => [k, true])) as Record<FeatureKey, boolean>;
  }

  const { has } = await auth();
  return Object.fromEntries(
    keys.map((k) => [k, has ? has({ feature: FEATURES[k] }) : true]),
  ) as Record<FeatureKey, boolean>;
}
