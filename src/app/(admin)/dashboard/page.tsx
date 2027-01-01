import Link from 'next/link';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { Money } from '@/components/common/Money';
import { Empty, Panel, Readout } from '@/components/common/Panel';
import ShopLink from '@/components/common/ShopLink';
import { VehicleStatusChip } from '@/components/common/StatusChip';
import { When, describeGap } from '@/components/common/When';
import { LevelBar } from '@/components/trace/EnvelopeTrace';
import { FreeTracePanel } from '@/components/trace/FreeTracePanel';
import { requireScreenPrincipal } from '@/lib/data-server';
import { downtime, freeOverTime, utilisation, utilisationTotals } from '@/server/capacity';
import { sourceMix } from '@/server/positions';
import { listRentals } from '@/server/rentals';
import { listVehicles } from '@/server/vehicles';
import { DAY_MS, WEEK_MS } from '@/server/shared';

export const metadata: Metadata = {
  title: 'Fleet · Ascendry',
  description: 'What the fleet is doing right now, and what it did this week.',
};

/**
 * The fleet reading: where every machine is, and what it earned.
 *
 * Deliberately not a row of KPI cards. Every figure here is printed against the
 * thing it is measured against — out of a fleet of forty, against last week,
 * against the hours it was actually available — because a bare number invites
 * the reader to supply their own denominator, and they will supply a flattering
 * one.
 */
/** The window the signature trace covers, stated on the panel itself. */
const TRACE_DAYS = 14;

export default async function FleetDashboard() {
  const principal = await requireScreenPrincipal();
  const t = await getTranslations('admin.dashboard.fleet');
  const now = new Date();
  const weekAgo = new Date(now.getTime() - WEEK_MS);

  const [vehicles, out, overdue, util, down, mix, free] = await Promise.all([
    listVehicles(principal),
    listRentals(principal, { status: 'out', limit: 500 }),
    listRentals(principal, { overdue: true, limit: 50 }),
    utilisation(principal, { from: weekAgo, to: now }),
    downtime(principal),
    sourceMix(principal, weekAgo),
    freeOverTime(principal, { days: TRACE_DAYS }),
  ]);

  const totals = utilisationTotals(util);
  const fleet = vehicles.length;
  const byStatus = (status: string) => vehicles.filter((v) => v.status === status).length;
  const available = byStatus('available');

  // A reading with no measurement behind it is worse than no reading: say so.
  const unplaced = vehicles.filter((v) => v.positionAt === null).length;
  const stale = vehicles.filter(
    (v) => v.positionAt !== null && now.getTime() - v.positionAt.getTime() > DAY_MS,
  ).length;

  const measured = mix.find((m) => m.source === 'magnet_tag')?.readings ?? 0;
  const readings = mix.reduce((sum, m) => sum + m.readings, 0);

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-title-sm font-semibold text-gray-900 dark:text-gray-100">
          {t('heading')}
        </h1>
        <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
          {t('readAt')} <When at={now} className="font-mono" />.
        </p>
      </header>

      {/*
        Above the fleet reading on purpose. A shop with no customers has no
        fleet reading worth looking at, and this is the only screen that says
        where customers come from.
      */}
      <ShopLink />

      <FreeTracePanel traces={free} days={TRACE_DAYS} />

      <Panel title={t('rightNow')}>
        <div className="grid grid-cols-2 gap-x-6 gap-y-6 sm:grid-cols-3 lg:grid-cols-5">
          <Readout
            label={t('freeToRent')}
            value={available}
            against={t('freeToRentAgainst', { fleet })}
            state={fleet > 0 && available / fleet < 0.15 ? 'warn' : 'good'}
          />
          <Readout
            label={t('onTheRoad')}
            value={out.length}
            against={t('onTheRoadAgainst', { count: byStatus('reserved') })}
          />
          <Readout
            label={t('overdue')}
            value={overdue.length}
            against={overdue.length === 0 ? t('overdueNone') : t('overdueSome')}
            state={overdue.length === 0 ? 'good' : 'breach'}
          />
          <Readout
            label={t('offTheRoad')}
            value={down.outOfPlayNow}
            against={t('offTheRoadAgainst', { pct: down.outOfPlayPct })}
            state={down.outOfPlayPct > 15 ? 'warn' : 'neutral'}
          />
          <Readout
            label={t('earnedThisWeek')}
            value={<Money cents={totals.revenueCents} short />}
            against={t('earnedAgainst', {
              earning: totals.fleet - totals.idle,
              fleet: totals.fleet,
            })}
          />
        </div>
      </Panel>

      <div className="grid gap-5 lg:grid-cols-3">
        <Panel
          title={t('utilisationTitle')}
          note={t('utilisationNote')}
          className="lg:col-span-2"
        >
          {util.length === 0 ? (
            <Empty what={t('utilisationEmptyWhat')} how={t('utilisationEmptyHow')} />
          ) : (
            <>
              <div className="grid grid-cols-3 gap-6">
                <Readout
                  label={t('medianMachine')}
                  value={`${totals.medianPct}%`}
                  against={t('medianAgainst')}
                />
                <Readout
                  label={t('earnedNothing')}
                  value={totals.idle}
                  against={t('earnedNothingAgainst', { fleet: totals.fleet })}
                  state={totals.idle > totals.fleet / 3 ? 'warn' : 'neutral'}
                />
                <Readout
                  label={t('revenuePerMachine')}
                  value={
                    <Money
                      cents={totals.fleet ? Math.round(totals.revenueCents / totals.fleet) : 0}
                      short
                    />
                  }
                  against={t('revenuePerMachineAgainst')}
                />
              </div>

              <table className="mt-5 min-w-full tabular">
                <thead className="border-b border-gray-200 dark:border-gray-800">
                  <tr className="text-left text-theme-xs font-medium text-gray-500 dark:text-gray-400">
                    <th className="pb-2 font-normal">{t('colMachine')}</th>
                    <th className="pb-2 font-normal">{t('colStation')}</th>
                    <th className="pb-2 font-normal">{t('colRented')}</th>
                    <th className="pb-2 pl-3 font-normal">{t('colShare')}</th>
                    <th className="pb-2 text-right font-normal">{t('colEarned')}</th>
                  </tr>
                </thead>
                <tbody>
                  {[...util]
                    .sort((a, b) => b.utilisationPct - a.utilisationPct)
                    .slice(0, 8)
                    .map((row) => (
                      <tr
                        key={row.vehicleId}
                        className="border-b border-gray-100 last:border-0 dark:border-gray-800/60"
                      >
                        <td className="py-2 text-theme-sm">
                          <Link
                            href={`/fleet/${row.vehicleId}`}
                            className="font-medium text-brand-600 hover:underline dark:text-brand-300"
                          >
                            {row.plate ?? `${row.typeName} #${row.vehicleId}`}
                          </Link>
                        </td>
                        <td className="py-2 text-theme-xs text-gray-600 dark:text-gray-400">
                          {row.stationName}
                        </td>
                        <td className="py-2 font-mono text-theme-xs">
                          {Math.round(row.rentedHours)} h
                          <span className="text-gray-400">
                            {' '}
                            / {Math.round(row.windowHours - row.downHours)} h
                          </span>
                        </td>
                        <td className="w-48 py-2 pl-3">
                          <LevelBar
                            value={row.utilisationPct}
                            okAt={40}
                            lowAt={15}
                            title={t('shareTitle', { pct: row.utilisationPct })}
                          />
                        </td>
                        <td className="py-2 text-right font-mono text-theme-xs">
                          <Money cents={row.revenueCents} short />
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
              {util.length > 8 && (
                <p className="mt-3 text-theme-xs text-gray-500 dark:text-gray-400">
                  {t('eightOf', { total: util.length })}{' '}
                  <Link
                    href="/dashboard/revenue"
                    className="text-brand-600 hover:underline dark:text-brand-300"
                  >
                    {t('allWithMoney')}
                  </Link>
                  .
                </p>
              )}
            </>
          )}
        </Panel>

        <div className="space-y-5">
          <Panel title={t('positionsTitle')} note={t('positionsNote')}>
            {readings === 0 ? (
              <Empty what={t('positionsEmptyWhat')} how={t('positionsEmptyHow')} />
            ) : (
              <div className="space-y-4">
                <Readout
                  label={t('measuredByTag')}
                  value={`${Math.round((measured / readings) * 100)}%`}
                  against={t('measuredAgainst', { measured, readings })}
                  state={measured === 0 ? 'warn' : 'good'}
                />
                <ul className="space-y-1.5">
                  {[...mix]
                    .sort((a, b) => b.readings - a.readings)
                    .map((m) => (
                      <li
                        key={m.source}
                        className="flex items-baseline justify-between text-theme-xs"
                      >
                        <span className="text-gray-600 dark:text-gray-400">
                          {m.source.replace('_', ' ')}
                        </span>
                        <span className="font-mono tabular">{m.readings}</span>
                      </li>
                    ))}
                </ul>
                {(unplaced > 0 || stale > 0) && (
                  <p className="border-t border-gray-200 pt-3 text-theme-xs text-gray-600 dark:border-gray-800 dark:text-gray-400">
                    {unplaced > 0 && (
                      <>
                        {t.rich('unplaced', {
                          count: unplaced,
                          b: (chunks) => (
                            <strong className="text-gray-900 dark:text-white">{chunks}</strong>
                          ),
                        })}{' '}
                      </>
                    )}
                    {stale > 0 &&
                      t.rich('stale', {
                        count: stale,
                        b: (chunks) => (
                          <strong className="text-gray-900 dark:text-white">{chunks}</strong>
                        ),
                      })}
                  </p>
                )}
              </div>
            )}
          </Panel>

          <Panel
            title={t('attentionTitle')}
            aside={
              <Link
                href="/fleet/maintenance"
                className="text-theme-sm font-medium text-brand-600 hover:underline dark:text-brand-400"
              >
                {t('attentionLink')}
              </Link>
            }
          >
            {overdue.length === 0 && down.items.length === 0 ? (
              <Empty what={t('attentionEmptyWhat')} how={t('attentionEmptyHow')} />
            ) : (
              <ul className="space-y-2.5">
                {overdue.slice(0, 4).map((rental) => {
                  const gap = describeGap(now, rental.dueAt);
                  return (
                    <li key={rental.id} className="text-theme-sm">
                      <Link
                        href={`/rentals/${rental.id}`}
                        className="font-medium text-error-600 hover:underline dark:text-error-300"
                      >
                        {rental.reference}
                      </Link>{' '}
                      <span className="text-gray-600 dark:text-gray-400">
                        {rental.plate ?? rental.vehicleTypeName} ·{' '}
                        <span className="font-mono">{t('late', { gap: gap.text })}</span> ·{' '}
                        {rental.customerName}
                      </span>
                    </li>
                  );
                })}
                {down.items.slice(0, 4).map((item) => (
                  <li
                    key={`${item.vehicleId}-${item.reason}`}
                    className="text-theme-sm text-gray-600 dark:text-gray-400"
                  >
                    <Link
                      href={`/fleet/${item.vehicleId}`}
                      className="font-medium text-gray-900 hover:underline dark:text-white"
                    >
                      {item.plate ?? `${item.typeName} #${item.vehicleId}`}
                    </Link>{' '}
                    {item.detail}
                    {item.dueAt && (
                      <>
                        {' · '}
                        <When at={item.dueAt} mode="date" className="font-mono" />
                      </>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>

      <Panel
        title={t('outTitle')}
        aside={
          <Link
            href="/rentals/out"
            className="text-theme-sm font-medium text-brand-600 hover:underline dark:text-brand-400"
          >
            {t('outLink')}
          </Link>
        }
        flush
      >
        {out.length === 0 ? (
          <Empty what={t('outEmptyWhat')} how={t('outEmptyHow')} />
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full tabular">
              <thead className="border-b border-gray-200 dark:border-gray-800">
                <tr className="text-left text-theme-xs font-medium text-gray-500 dark:text-gray-400">
                  <th className="px-5 py-2.5 font-normal">{t('colReference')}</th>
                  <th className="px-5 py-2.5 font-normal">{t('colMachine')}</th>
                  <th className="px-5 py-2.5 font-normal">{t('colCustomer')}</th>
                  <th className="px-5 py-2.5 font-normal">{t('colDueBack')}</th>
                  <th className="px-5 py-2.5 font-normal">{t('colState')}</th>
                  <th className="px-5 py-2.5 text-right font-normal">{t('colToCollect')}</th>
                </tr>
              </thead>
              <tbody>
                {out.slice(0, 10).map((rental) => {
                  const gap = describeGap(now, rental.dueAt);
                  const owing =
                    rental.priceCents +
                    rental.deliveryFeeCents +
                    rental.lateFeeCents -
                    rental.takenCents;
                  return (
                    <tr
                      key={rental.id}
                      className="border-b border-gray-100 last:border-0 dark:border-gray-800/60"
                    >
                      <td className="px-5 py-2.5 text-theme-sm">
                        <Link
                          href={`/rentals/${rental.id}`}
                          className="font-mono font-medium text-brand-600 hover:underline dark:text-brand-300"
                        >
                          {rental.reference}
                        </Link>
                      </td>
                      <td className="px-5 py-2.5 text-theme-sm">
                        {rental.plate ?? rental.vehicleTypeName}
                      </td>
                      <td className="px-5 py-2.5 text-theme-sm text-gray-600 dark:text-gray-400">
                        {rental.customerName}
                      </td>
                      <td className="px-5 py-2.5 text-theme-xs">
                        <When at={rental.dueAt} />
                      </td>
                      <td className="px-5 py-2.5">
                        <span
                          className={`font-mono text-[11px] tabular ${
                            gap.late
                              ? 'text-error-600 dark:text-error-300'
                              : 'text-gray-600 dark:text-gray-400'
                          }`}
                        >
                          {gap.late
                            ? t('late', { gap: gap.text })
                            : t('toGo', { gap: gap.text })}
                        </span>
                      </td>
                      <td className="px-5 py-2.5 text-right font-mono text-theme-xs">
                        {owing > 0 ? <Money cents={owing} /> : <span className="text-gray-400">—</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Panel title={t('byStateTitle')} flush>
        <div className="grid grid-cols-2 divide-gray-200 sm:grid-cols-3 lg:grid-cols-6 lg:divide-x dark:divide-gray-800">
          {(['available', 'reserved', 'rented', 'in_transit', 'maintenance', 'retired'] as const).map(
            (status) => (
              <div key={status} className="px-5 py-4">
                <VehicleStatusChip status={status} />
                <div className="mt-2 text-title-sm font-bold tabular text-gray-900 dark:text-white">
                  {byStatus(status)}
                </div>
              </div>
            ),
          )}
        </div>
      </Panel>
    </div>
  );
}
