'use client';

import { PricingTable } from '@clerk/nextjs';
import { useTranslations } from 'next-intl';

import { billingEnabled } from '@/lib/plans';

/**
 * Clerk's pricing table, or an honest account of why it is absent.
 *
 * `<PricingTable />` throws in development when Billing is not enabled on the
 * instance, and renders empty in production — both of which read as a broken
 * page. So it is only mounted when this deployment says it charges, and the
 * other case is written out in words.
 *
 * The subscriber is the **organization**, not the owner's personal account, so
 * this is `for="organization"`. On user plans the subscription belonged to
 * whoever signed up first and left with them; a business's plan has to outlive
 * the person who set it up.
 *
 * Clerk settles in US dollars and cannot price a plan in đồng, so the amounts
 * this table prints are the dollar amounts actually charged. The đồng figures
 * an operator is quoted live on `/pricing`, converted at a stated rate — which
 * is why the rate sheet, and not this table, is the page that does the
 * persuading.
 */
export default function BillingPanel() {
  const t = useTranslations('admin.subscription.billing');

  if (!billingEnabled()) {
    return (
      <div className="space-y-2">
        <p className="text-theme-sm text-gray-700 dark:text-gray-300">
          {t('noPlans')}
        </p>
        <p className="max-w-prose text-theme-xs text-gray-600 dark:text-gray-400">
          {t('noPlansWhy')}
        </p>
      </div>
    );
  }

  return <PricingTable for="organization" />;
}
