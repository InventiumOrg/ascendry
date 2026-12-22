import Link from 'next/link';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { Money } from '@/components/common/Money';
import { Empty, Panel, Readout } from '@/components/common/Panel';
import { When } from '@/components/common/When';
import { LevelBar } from '@/components/trace/EnvelopeTrace';
import { requireScreenPrincipal } from '@/lib/data-server';
import { utilisation, utilisationTotals } from '@/server/capacity';
import { listPartners } from '@/server/partners';
import { listRentals } from '@/server/rentals';
import { DAY_MS } from '@/server/shared';

export const metadata: Metadata = {
  title: 'Revenue · Ascendry',
  description: 'What each machine earned, and what is still to be collected.',
};

/** The three windows, named by message key rather than by their English words. */
const WINDOWS = [
  { days: 7, key: 'window7' },
  { days: 30, key: 'window30' },
  { days: 90, key: 'window90' },
] as const;

/**
 * What was earned, by machine, and what has not been collected.
 *
 * Revenue and money-in-hand are shown as two figures and never added: a rental
 * priced at twenty dollars that nobody has paid for is revenue and is not cash,
 * and a screen that merges them tells an owner they are fine when they are owed
 * a week's takings. Deposits are kept out of revenue entirely — they are the
 * customer's money being held.
 */
export default async function RevenueDashboard({
  searchParams,
}: {
  searchParams: Promise<{ days?: string }>;
}) {
  const principal = await requireScreenPrincipal();
  const t = await getTranslations('admin.dashboard.revenue');
  const params = await searchParams;

  const requested = Number(params.days);
  const days = WINDOWS.some((w) => w.days === requested) ? requested : 30;
  const now = new Date();
  const from = new Date(now.getTime() - days * DAY_MS);

  const [util, rentals, partners] = await Promise.all([
    utilisation(principal, { from, to: now }),
    listRentals(principal, { limit: 1000 }),
    listPartners(principal),
  ]);

  const totals = utilisationTotals(util);
  const inWindow = rentals.filter((r) => r.startAt >= from);

  // Owed: priced work that money has not arrived for. Deposits are excluded
  // from the numerator by `balanceOf`'s own rule, and so excluded here.
  const owed = rentals
    .filter((r) => !['declined', 'cancelled'].includes(r.status))
    .reduce((sum, r) => {
      const due = r.priceCents + r.deliveryFeeCents + r.lateFeeCents - r.takenCents;
      return due > 0 ? sum + due : sum;
    }, 0);

  const lateFees = inWindow.reduce((sum, r) => sum + r.lateFeeCents, 0);
  const delivery = inWindow.reduce((sum, r) => sum + r.deliveryFeeCents, 0);
  const heldDocuments = rentals.reduce((sum, r) => sum + r.heldDocuments, 0);
  const commission = partners.reduce((sum, p) => sum + p.commissionCents, 0);

  const byType = new Map<string, { revenue: number; machines: number; hours: number }>();
  for (const row of util) {
    const current = byType.get(row.typeName) ?? { revenue: 0, machines: 0, hours: 0 };
    current.revenue += row.revenueCents;
    current.machines += 1;
    current.hours += row.rentedHours;
    byType.set(row.typeName, current);
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-title-sm font-semibold text-gray-900 dark:text-gray-100">
            {t('heading')}
          </h1>
          <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
            {t.rich('between', {
              from: () => <When at={from} mode="date" />,
              to: () => <When at={now} mode="date" />,
            })}
          </p>
        </div>
        <nav className="flex gap-1.5">
          {WINDOWS.map((window) => (
            <Link
              key={window.days}
              href={`/dashboard/revenue?days=${window.days}`}
              aria-current={window.days === days ? 'page' : undefined}
              className={`label-cap-sm border px-3 py-2 font-medium ${
                window.days === days
                  ? 'border-brand-500 bg-brand-500 text-white'
                  : 'border-gray-300 text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/5'
              }`}
            >
              {t(window.key)}
            </Link>
          ))}
        </nav>
      </header>

      <Panel title={t('overDays', { days })}>
        <div className="grid grid-cols-2 gap-x-6 gap-y-6 sm:grid-cols-3 lg:grid-cols-5">
          <Readout
            label={t('rentalRevenue')}
            value={<Money cents={totals.revenueCents} short />}
            against={t('rentalRevenueAgainst', { count: inWindow.length })}
          />
          <Readout
            label={t('stillToCollect')}
            value={<Money cents={owed} short />}
            against={owed === 0 ? t('owedNone') : t('owedSome')}
            state={owed > totals.revenueCents / 4 ? 'warn' : 'neutral'}
          />
          <Readout
            label={t('lateFees')}
            value={<Money cents={lateFees} short />}
            against={t('lateFeesAgainst', {
              count: inWindow.filter((r) => r.lateFeeCents > 0).length,
            })}
          />
          <Readout
            label={t('deliveryFees')}
            value={<Money cents={delivery} short />}
            against={t('deliveryFeesAgainst', {
              count: inWindow.filter((r) => r.pickup === 'delivery').length,
            })}
          />
          <Readout
            label={t('partnerCommission')}
            value={<Money cents={commission} short />}
            against={t('partnerCommissionAgainst')}
          />
        </div>
        {heldDocuments > 0 && (
          <p className="mt-5 border-t border-gray-200 pt-4 text-theme-sm text-gray-600 dark:border-gray-800 dark:text-gray-400">
            {t.rich('heldDocuments', {
              count: heldDocuments,
              b: (chunks) => (
                <strong className="text-orange-600 dark:text-orange-300">{chunks}</strong>
              ),
            })}
          </p>
        )}
      </Panel>

      <div className="grid gap-5 lg:grid-cols-3">
        <Panel title={t('byTypeTitle')} className="lg:col-span-1">
          {byType.size === 0 ? (
            <Empty what={t('byTypeEmptyWhat')} how={t('byTypeEmptyHow')} />
          ) : (
            <ul className="space-y-3.5">
              {[...byType.entries()]
                .sort((a, b) => b[1].revenue - a[1].revenue)
                .map(([name, row]) => (
                  <li key={name}>
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="text-theme-sm text-gray-900 dark:text-white">
                        {name}
                      </span>
                      <span className="font-mono text-theme-xs tabular">
                        <Money cents={row.revenue} short />
                      </span>
                    </div>
                    <div className="mt-1 font-mono text-[11px] text-gray-500 tabular dark:text-gray-400">
                      {t('typeLine', {
                        machines: row.machines,
                        hours: Math.round(row.hours),
                      })}{' '}
                      <Money cents={Math.round(row.revenue / row.machines)} short />{' '}
                      {t('typeEach')}
                    </div>
                  </li>
                ))}
            </ul>
          )}
        </Panel>

        <Panel
          title={t('everyMachineTitle')}
          note={t('everyMachineNote')}
          className="lg:col-span-2"
          flush
        >
          {util.length === 0 ? (
            <Empty what={t('everyMachineEmptyWhat')} how={t('everyMachineEmptyHow')} />
          ) : (
            <div className="max-h-[32rem] overflow-y-auto">
              <table className="min-w-full tabular">
                <thead className="sticky top-0 border-b border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900">
                  <tr className="text-left text-theme-xs font-medium text-gray-500 dark:text-gray-400">
                    <th className="px-5 py-2.5 font-normal">{t('colMachine')}</th>
                    <th className="px-5 py-2.5 font-normal">{t('colStation')}</th>
                    <th className="px-5 py-2.5 text-right font-normal">{t('colRentals')}</th>
                    <th className="px-5 py-2.5 pl-3 font-normal">{t('colUtilisation')}</th>
                    <th className="px-5 py-2.5 text-right font-normal">{t('colEarned')}</th>
                  </tr>
                </thead>
                <tbody>
                  {[...util]
                    .sort((a, b) => b.revenueCents - a.revenueCents)
                    .map((row) => (
                      <tr
                        key={row.vehicleId}
                        className="border-b border-gray-100 last:border-0 dark:border-gray-800/60"
                      >
                        <td className="px-5 py-2.5 text-theme-sm">
                          <Link
                            href={`/fleet/${row.vehicleId}`}
                            className="font-medium text-brand-600 hover:underline dark:text-brand-300"
                          >
                            {row.plate ?? `${row.typeName} #${row.vehicleId}`}
                          </Link>
                          <span className="ml-2 text-theme-xs text-gray-500 dark:text-gray-400">
                            {row.typeName}
                          </span>
                        </td>
                        <td className="px-5 py-2.5 text-theme-xs text-gray-600 dark:text-gray-400">
                          {row.stationName}
                        </td>
                        <td className="px-5 py-2.5 text-right font-mono text-theme-xs">
                          {row.rentals}
                        </td>
                        <td className="w-40 px-5 py-2.5 pl-3">
                          <LevelBar
                            value={row.utilisationPct}
                            okAt={40}
                            lowAt={15}
                            title={t('shareTitle', { pct: row.utilisationPct })}
                          />
                        </td>
                        <td className="px-5 py-2.5 text-right font-mono text-theme-xs">
                          <Money cents={row.revenueCents} />
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
}
