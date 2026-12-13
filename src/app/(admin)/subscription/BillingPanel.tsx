'use client';

import { PricingTable } from '@clerk/nextjs';

import { billingEnabled } from '@/lib/plans';

/**
 * Clerk's pricing table, or an honest account of why it is absent.
 *
 * `<PricingTable />` throws in development when Billing is not enabled on the
 * instance, and renders empty in production — both of which read as a broken
 * page. So it is only mounted when this deployment says it charges, and the
 * other case is written out in words.
 *
 * Ascendry uses Clerk's **user** plans, not organization plans: one operator owns
 * one business and is its first admin, so the subscriber is that person's
 * account. Hence no `for="organization"`.
 */
export default function BillingPanel() {
  if (!billingEnabled()) {
    return (
      <div className="space-y-2">
        <p className="text-theme-sm text-gray-700 dark:text-gray-300">
          There are no plans to show: this deployment is not set up to charge.
        </p>
        <p className="max-w-prose text-theme-xs text-gray-600 dark:text-gray-400">
          Clerk&rsquo;s pricing table is deliberately not mounted here. Rendered
          against an instance with Billing disabled it either throws or renders
          nothing, and an empty panel would suggest you have no plans available
          rather than that nobody has turned billing on.
        </p>
      </div>
    );
  }

  return <PricingTable />;
}
