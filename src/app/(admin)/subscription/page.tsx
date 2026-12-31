import Link from 'next/link';
import { Suspense } from 'react';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { Empty, Panel, Readout } from '@/components/common/Panel';
import { requireScreenPrincipal } from '@/lib/data-server';
import {
  FEATURES,
  PLANS,
  billingEnabled,
  currentPlan,
  entitlements,
} from '@/lib/entitlements';
import { canManageUsers } from '@/lib/roles';
import { listPartners } from '@/server/partners';
import { listStations } from '@/server/stations';
import { membersOf } from '@/server/principal';
import { listVehicles } from '@/server/vehicles';

import BillingPanel from './BillingPanel';

export const metadata: Metadata = {
  title: 'Subscription · Ascendry',
  description: 'What this business is paying for, and what that allows.',
};

// The order the entitlements read in. Their names, one-line notes and usage
// sentences are `admin.subscription.feature*`, keyed by the same feature key.
const FEATURE_ORDER = [
  'partnerChannel',
  'capacityPlanning',
  'positionIngest',
  'documentStorage',
] as const satisfies readonly (keyof typeof FEATURES)[];

/**
 * What this business is on, and what it is using.
 *
 * The usage figures beside each entitlement are the point: a plan page that only
 * lists what you *could* do is a sales page. These say what the business
 * actually has — three stations, forty machines, two partners — so an upgrade
 * or a downgrade is a decision with numbers behind it.
 */
export default async function SubscriptionPage() {
  const principal = await requireScreenPrincipal();
  const t = await getTranslations('admin.subscription');
  const [plan, allowed, stations, vehicles, partners, members] = await Promise.all([
    currentPlan(),
    entitlements(),
    listStations(principal),
    listVehicles(principal),
    listPartners(principal),
    membersOf(principal),
  ]);

  const admin = canManageUsers(principal);
  const live = vehicles.filter((v) => v.status !== 'retired');
  const tagged = live.filter((v) => v.tagId).length;

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-title-sm font-semibold text-gray-900 dark:text-gray-100">
          {t('heading')}
        </h1>
        <p className="mt-1 max-w-prose text-sm text-gray-600 dark:text-gray-400">
          {t('intro')}
        </p>
      </header>

      {!billingEnabled() && (
        <Panel title={t('notChargedTitle')}>
          <p className="max-w-prose text-theme-sm text-gray-700 dark:text-gray-300">
            {t('notChargedBody')}
          </p>
          <p className="mt-2 max-w-prose text-theme-xs text-gray-600 dark:text-gray-400">
            {t.rich('notChargedHow', {
              code: () => (
                <code className="font-mono">NEXT_PUBLIC_CLERK_BILLING_ENABLED=true</code>
              ),
            })}
          </p>
        </Panel>
      )}

      <div className="grid gap-5 lg:grid-cols-3">
        <Panel title={t('businessTitle')} className="lg:col-span-2">
          <div className="grid grid-cols-2 gap-6 sm:grid-cols-4">
            <Readout
              label={t('planLabel')}
              value={
                <span className="text-theme-xl">
                  {plan.name ??
                    t(
                      plan.reason === 'unbilled'
                        ? 'planUnbilled'
                        : plan.reason === 'unknown'
                          ? 'planUnknown'
                          : 'planFree',
                    )}
                </span>
              }
              against={
                plan.slug ? t('planSlug', { slug: plan.slug }) : t('nothingToPay')
              }
            />
            <Readout
              label={t('stationsLabel')}
              value={stations.length}
              against={t('stationsAgainst')}
            />
            <Readout
              label={t('machinesLabel')}
              value={live.length}
              against={t('machinesAgainst', { count: tagged })}
            />
            <Readout
              label={t('peopleLabel')}
              value={members.length}
              against={t('peopleAgainst', {
                count: members.filter((m) => m.role === 'admin').length,
              })}
            />
          </div>
        </Panel>

        <Panel title={t('plansTitle')} note={t('plansNote')}>
          <ul className="space-y-3">
            {PLANS.map((option) => (
              <li
                key={option.slug}
                className={`border px-3 py-2.5 ${
                  plan.slug === option.slug
                    ? 'border-brand-500 bg-brand-25 dark:border-brand-500 dark:bg-brand-500/10'
                    : 'border-gray-200 dark:border-gray-800'
                }`}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span className="label-cap-sm font-medium text-gray-900 dark:text-white">
                    {option.name}
                  </span>
                  {plan.slug === option.slug && (
                    <span className="label-cap !text-brand-600 dark:!text-brand-300">
                      {t('current')}
                    </span>
                  )}
                </div>
                <p className="mt-1 text-theme-xs text-gray-600 dark:text-gray-400">
                  {t(`planNote.${option.slug}`)}
                </p>
              </li>
            ))}
          </ul>
        </Panel>
      </div>

      <Panel
        title={t('featuresTitle')}
        note={t('featuresNote')}
      >
        <ul className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
          {FEATURE_ORDER.map((key) => {
            const on = allowed[key];
            const usage =
              key === 'partnerChannel'
                ? t('featureUsage.partnerChannel', { count: partners.length })
                : key === 'positionIngest'
                  ? t('featureUsage.positionIngest', {
                      tagged,
                      total: live.length,
                    })
                  : key === 'capacityPlanning'
                    ? t('featureUsage.capacityPlanning', { count: stations.length })
                    : t('featureUsage.documentStorage');

            return (
              <li key={key} className="flex items-start gap-3">
                <span
                  aria-hidden
                  className={`mt-1.5 size-2 shrink-0 rounded-full ${
                    on ? 'bg-success-500' : 'bg-gray-300 dark:bg-gray-700'
                  }`}
                />
                <div>
                  <p className="text-theme-sm font-medium text-gray-900 dark:text-white">
                    {t(`feature.${key}`)}
                    <span
                      className={`ml-2 label-cap ${
                        on
                          ? '!text-success-600 dark:!text-success-300'
                          : '!text-gray-500 dark:!text-gray-400'
                      }`}
                    >
                      {on ? t('included') : t('notOnPlan')}
                    </span>
                  </p>
                  <p className="mt-0.5 text-theme-xs text-gray-600 dark:text-gray-400">
                    {t(`featureNote.${key}`)}
                  </p>
                  <p className="mt-0.5 font-mono text-[11px] text-gray-500 tabular dark:text-gray-400">
                    {usage}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      </Panel>

      {admin ? (
        <Panel
          title={t('changeTitle')}
          note={t('changeNote')}
        >
          <Suspense
            fallback={
              <p className="text-theme-sm text-gray-600 dark:text-gray-400">
                {t('loadingPlans')}
              </p>
            }
          >
            <BillingPanel />
          </Suspense>
        </Panel>
      ) : (
        <Panel>
          <Empty what={t('adminOnlyWhat')} how={t('adminOnlyHow')} />
        </Panel>
      )}

      <p className="text-theme-xs text-gray-500 dark:text-gray-400">
        {t.rich('renterNote', {
          rental: (chunks) => (
            <Link
              href="/rentals"
              className="text-brand-600 hover:underline dark:text-brand-300"
            >
              {chunks}
            </Link>
          ),
        })}
      </p>
    </div>
  );
}
