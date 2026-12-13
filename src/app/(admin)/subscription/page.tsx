import Link from 'next/link';
import { Suspense } from 'react';
import type { Metadata } from 'next';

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

const FEATURE_WORD: Record<keyof typeof FEATURES, { label: string; note: string }> = {
  partnerChannel: {
    label: 'Partner channel',
    note: 'Hotels and homestays can see availability and book for a guest.',
  },
  capacityPlanning: {
    label: 'Capacity planning',
    note: 'Demand forecasting, rebalancing worklists and downtime horizons.',
  },
  positionIngest: {
    label: 'Magnet-tag ingest',
    note: 'Tags report positions to the ledger instead of staff entering them.',
  },
  documentStorage: {
    label: 'Document storage',
    note: 'Encrypted ID and licence uploads for the pre-paid online flow.',
  },
};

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
          Subscription
        </h1>
        <p className="mt-1 max-w-prose text-sm text-gray-600 dark:text-gray-400">
          Billing is handled by Clerk. Ascendry keeps no subscription table of its
          own — your plan is read from your session, so there is only ever one
          answer to what you are paying for.
        </p>
      </header>

      {!billingEnabled() && (
        <Panel title="Not charged on this deployment">
          <p className="max-w-prose text-theme-sm text-gray-700 dark:text-gray-300">
            Billing is switched off here, so every feature is available and
            nothing is billed. This is the state a development instance and a
            self-hosted deployment are both in.
          </p>
          <p className="mt-2 max-w-prose text-theme-xs text-gray-600 dark:text-gray-400">
            Turning it on is deliberate: set{' '}
            <code className="font-mono">NEXT_PUBLIC_CLERK_BILLING_ENABLED=true</code> and
            enable Billing on the Clerk instance. Until both are true, the gate
            below stays open — a deployment with billing half-configured locks
            operators out of their own fleet, which is worse than not charging.
          </p>
        </Panel>
      )}

      <div className="grid gap-5 lg:grid-cols-3">
        <Panel title="This business" className="lg:col-span-2">
          <div className="grid grid-cols-2 gap-6 sm:grid-cols-4">
            <Readout
              label="Plan"
              value={<span className="text-theme-xl">{plan.name}</span>}
              against={plan.slug ? `slug ${plan.slug}` : 'nothing to pay'}
            />
            <Readout label="Stations" value={stations.length} against="in this business" />
            <Readout
              label="Machines"
              value={live.length}
              against={`${tagged} with a tag fitted`}
            />
            <Readout
              label="People"
              value={members.length}
              against={`${members.filter((m) => m.role === 'admin').length} admin`}
            />
          </div>
        </Panel>

        <Panel title="The plans" note="Defined in Clerk, not here.">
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
                      current
                    </span>
                  )}
                </div>
                <p className="mt-1 text-theme-xs text-gray-600 dark:text-gray-400">
                  {option.note}
                </p>
              </li>
            ))}
          </ul>
        </Panel>
      </div>

      <Panel
        title="What your plan allows"
        note="Gated by feature rather than by plan, so re-packaging the plans is a dashboard change and not a deployment."
      >
        <ul className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
          {(Object.keys(FEATURE_WORD) as (keyof typeof FEATURES)[]).map((key) => {
            const on = allowed[key];
            const usage =
              key === 'partnerChannel'
                ? `${partners.length} ${partners.length === 1 ? 'partner' : 'partners'} set up`
                : key === 'positionIngest'
                  ? `${tagged} of ${live.length} machines have a tag`
                  : key === 'capacityPlanning'
                    ? `${stations.length} ${stations.length === 1 ? 'station' : 'stations'} to plan for`
                    : 'uploads in the pre-paid flow';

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
                    {FEATURE_WORD[key].label}
                    <span
                      className={`ml-2 label-cap ${
                        on
                          ? '!text-success-600 dark:!text-success-300'
                          : '!text-gray-500 dark:!text-gray-400'
                      }`}
                    >
                      {on ? 'included' : 'not on this plan'}
                    </span>
                  </p>
                  <p className="mt-0.5 text-theme-xs text-gray-600 dark:text-gray-400">
                    {FEATURE_WORD[key].note}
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
          title="Change plan"
          note="Clerk's own checkout. Cards are handled there; Ascendry never sees one."
        >
          <Suspense
            fallback={
              <p className="text-theme-sm text-gray-600 dark:text-gray-400">
                Loading the plans…
              </p>
            }
          >
            <BillingPanel />
          </Suspense>
        </Panel>
      ) : (
        <Panel>
          <Empty
            what="Only an admin changes the plan."
            how="Ask whoever owns this business to open this page."
          />
        </Panel>
      )}

      <p className="text-theme-xs text-gray-500 dark:text-gray-400">
        Renter payments are a different thing entirely and are not billed here —
        see{' '}
        <Link href="/rentals" className="text-brand-600 hover:underline dark:text-brand-300">
          a rental
        </Link>{' '}
        for the money a customer owes you.
      </p>
    </div>
  );
}
