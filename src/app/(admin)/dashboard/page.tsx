import Link from 'next/link';
import type { Metadata } from 'next';

import { Money } from '@/components/common/Money';
import { Empty, Panel, Readout } from '@/components/common/Panel';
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
        <h1 className="text-title-sm font-semibold text-gray-900 dark:text-gray-100">Fleet</h1>
        <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
          Everything below is a count of rows, read at{' '}
          <When at={now} className="font-mono" />.
        </p>
      </header>

      <FreeTracePanel traces={free} days={TRACE_DAYS} />

      <Panel title="Right now">
        <div className="grid grid-cols-2 gap-x-6 gap-y-6 sm:grid-cols-3 lg:grid-cols-5">
          <Readout
            label="Free to rent"
            value={available}
            against={`of ${fleet} machines`}
            state={fleet > 0 && available / fleet < 0.15 ? 'warn' : 'good'}
          />
          <Readout
            label="On the road"
            value={out.length}
            against={`${byStatus('reserved')} promised but not collected`}
          />
          <Readout
            label="Overdue"
            value={overdue.length}
            against={overdue.length === 0 ? 'nothing late' : 'past the return time'}
            state={overdue.length === 0 ? 'good' : 'breach'}
          />
          <Readout
            label="Off the road"
            value={down.outOfPlayNow}
            against={`${down.outOfPlayPct}% of the fleet`}
            state={down.outOfPlayPct > 15 ? 'warn' : 'neutral'}
          />
          <Readout
            label="Earned this week"
            value={<Money cents={totals.revenueCents} short />}
            against={`${totals.fleet - totals.idle} of ${totals.fleet} machines earned`}
          />
        </div>
      </Panel>

      <div className="grid gap-5 lg:grid-cols-3">
        <Panel
          title="Utilisation, last 7 days"
          note="Hours rented against the hours each machine was available — not against the calendar, so a week on a ramp does not count as a week of failing to earn."
          className="lg:col-span-2"
        >
          {util.length === 0 ? (
            <Empty
              what="No machines to measure."
              how="Add a vehicle under Fleet, and this fills in as it starts earning."
            />
          ) : (
            <>
              <div className="grid grid-cols-3 gap-6">
                <Readout
                  label="Median machine"
                  value={`${totals.medianPct}%`}
                  against="of its available hours"
                />
                <Readout
                  label="Earned nothing"
                  value={totals.idle}
                  against={`of ${totals.fleet} machines`}
                  state={totals.idle > totals.fleet / 3 ? 'warn' : 'neutral'}
                />
                <Readout
                  label="Revenue per machine"
                  value={
                    <Money
                      cents={totals.fleet ? Math.round(totals.revenueCents / totals.fleet) : 0}
                      short
                    />
                  }
                  against="fleet average, 7 days"
                />
              </div>

              <table className="mt-5 min-w-full tabular">
                <thead className="border-b border-gray-200 dark:border-gray-800">
                  <tr className="text-left text-theme-xs font-medium text-gray-500 dark:text-gray-400">
                    <th className="pb-2 font-normal">Machine</th>
                    <th className="pb-2 font-normal">Station</th>
                    <th className="pb-2 font-normal">Rented</th>
                    <th className="pb-2 pl-3 font-normal">Share of available hours</th>
                    <th className="pb-2 text-right font-normal">Earned</th>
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
                            title={`${row.utilisationPct}% of available hours`}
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
                  Eight of {util.length} machines, busiest first.{' '}
                  <Link
                    href="/dashboard/revenue"
                    className="text-brand-600 hover:underline dark:text-brand-300"
                  >
                    All of them, with the money
                  </Link>
                  .
                </p>
              )}
            </>
          )}
        </Panel>

        <div className="space-y-5">
          <Panel
            title="Where the positions come from"
            note="A seeded position is not the same kind of fact as a measured one."
          >
            {readings === 0 ? (
              <Empty
                what="No position readings this week."
                how="Fit a tag, or point the ingest endpoint at this tenant; until then the map has nothing to draw."
              />
            ) : (
              <div className="space-y-4">
                <Readout
                  label="Measured by a tag"
                  value={`${Math.round((measured / readings) * 100)}%`}
                  against={`${measured} of ${readings} readings, 7 days`}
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
                        <strong className="text-gray-900 dark:text-white">{unplaced}</strong>{' '}
                        {unplaced === 1 ? 'machine has' : 'machines have'} never reported a
                        position and {unplaced === 1 ? 'is' : 'are'} not on the map.{' '}
                      </>
                    )}
                    {stale > 0 && (
                      <>
                        <strong className="text-gray-900 dark:text-white">{stale}</strong> last
                        reported over a day ago.
                      </>
                    )}
                  </p>
                )}
              </div>
            )}
          </Panel>

          <Panel
            title="Needs attention"
            aside={
              <Link
                href="/fleet/maintenance"
                className="text-theme-sm font-medium text-brand-600 hover:underline dark:text-brand-400"
              >
                Maintenance
              </Link>
            }
          >
            {overdue.length === 0 && down.items.length === 0 ? (
              <Empty
                what="Nothing is late and nothing is due."
                how="Overdue rentals and papers about to lapse appear here first."
              />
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
                        <span className="font-mono">{gap.text} late</span> ·{' '}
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
        title="On the road now"
        aside={
          <Link
            href="/rentals/out"
            className="text-theme-sm font-medium text-brand-600 hover:underline dark:text-brand-400"
          >
            All of them
          </Link>
        }
        flush
      >
        {out.length === 0 ? (
          <Empty
            what="Nothing is out."
            how="Confirmed rentals move here the moment they are handed out at the counter."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full tabular">
              <thead className="border-b border-gray-200 dark:border-gray-800">
                <tr className="text-left text-theme-xs font-medium text-gray-500 dark:text-gray-400">
                  <th className="px-5 py-2.5 font-normal">Reference</th>
                  <th className="px-5 py-2.5 font-normal">Machine</th>
                  <th className="px-5 py-2.5 font-normal">Customer</th>
                  <th className="px-5 py-2.5 font-normal">Due back</th>
                  <th className="px-5 py-2.5 font-normal">State</th>
                  <th className="px-5 py-2.5 text-right font-normal">To collect</th>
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
                          {gap.late ? `${gap.text} late` : `${gap.text} to go`}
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

      <Panel title="Fleet by state" flush>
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
