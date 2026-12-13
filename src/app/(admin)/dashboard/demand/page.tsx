import Link from 'next/link';
import type { Metadata } from 'next';

import { Empty, Panel, Readout } from '@/components/common/Panel';
import { When } from '@/components/common/When';
import { EnvelopeTrace } from '@/components/trace/EnvelopeTrace';
import { requireScreenPrincipal } from '@/lib/data-server';
import { DAY_PARTS, FORECAST_METHOD, demandVsSupply, rebalance } from '@/server/capacity';
import { listStations } from '@/server/stations';
import { DAY_MS } from '@/server/shared';

export const metadata: Metadata = {
  title: 'Demand · Ascendry',
  description: 'Expected demand against the machines actually free to meet it.',
};

/**
 * Demand against supply, and what to move.
 *
 * The forecast is a stated method, printed beside the figure, with the number of
 * weeks behind it — a mean of two Saturdays is a different claim from a mean of
 * twelve, and a screen that hides the difference is asking to be trusted more
 * than it has earned.
 */
export default async function DemandDashboard({
  searchParams,
}: {
  searchParams: Promise<{ day?: string }>;
}) {
  const principal = await requireScreenPrincipal();
  const params = await searchParams;

  // Tomorrow by default: today's demand is already half-spent, and the only
  // thing an operator can still act on is the next day's shortfall.
  const day = params.day ? new Date(`${params.day}T12:00:00`) : new Date(Date.now() + DAY_MS);
  const valid = !Number.isNaN(day.getTime());
  const target = valid ? day : new Date(Date.now() + DAY_MS);

  const [points, transfers, stations] = await Promise.all([
    demandVsSupply(principal, target),
    rebalance(principal, target),
    listStations(principal),
  ]);

  const weeks = points[0]?.weeks ?? 0;
  const breaches = points.filter((p) => p.breach);
  const byStation = new Map<number, typeof points>();
  for (const point of points) {
    const list = byStation.get(point.stationId) ?? [];
    list.push(point);
    byStation.set(point.stationId, list);
  }

  const isoDay = target.toISOString().slice(0, 10);

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-title-sm font-semibold text-gray-900 dark:text-gray-100">Demand</h1>
          <p className="mt-1 max-w-prose text-sm text-gray-600 dark:text-gray-400">
            {FORECAST_METHOD.toLowerCase()}. For{' '}
            <When at={target} mode="weekday" className="font-medium" />, over{' '}
            <strong className="font-mono">{weeks}</strong>{' '}
            {weeks === 1 ? 'week' : 'weeks'} of history.
          </p>
        </div>
        <form className="flex items-end gap-2">
          <label className="block">
            <span className="label-cap">Day</span>
            <input
              type="date"
              name="day"
              defaultValue={isoDay}
              className="mt-1.5 border border-gray-300 bg-white px-3 py-2 text-theme-sm tabular dark:border-gray-700 dark:bg-gray-900 dark:text-white"
            />
          </label>
          <button
            type="submit"
            className="label-cap-sm border border-gray-300 px-4 py-2.5 font-medium hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-white/5"
          >
            Look
          </button>
        </form>
      </header>

      {points.length === 0 ? (
        <Panel>
          <Empty
            what="Nothing to forecast yet."
            how={
              stations.length === 0
                ? 'Add a station first — demand is counted per station.'
                : 'A trailing same-weekday mean needs at least one earlier rental on this weekday. Trade for a week and this fills in.'
            }
          />
        </Panel>
      ) : (
        <>
          <Panel title="The shortfall">
            <div className="grid grid-cols-2 gap-6 sm:grid-cols-4">
              <Readout
                label="Parts of the day short"
                value={breaches.length}
                against={`of ${points.length} station-parts`}
                state={breaches.length === 0 ? 'good' : 'breach'}
              />
              <Readout
                label="Machines short, worst part"
                value={
                  breaches.length === 0
                    ? 0
                    : Math.max(...breaches.map((b) => Math.ceil(b.forecast) - b.supply))
                }
                against="at a single station"
                state={breaches.length === 0 ? 'good' : 'warn'}
              />
              <Readout
                label="Transfers suggested"
                value={transfers.length}
                against={transfers.length === 0 ? 'nothing worth moving' : 'see the worklist'}
              />
              <Readout
                label="History behind it"
                value={`${weeks} wk`}
                against={weeks < 4 ? 'thin — read it loosely' : 'enough to lean on'}
                state={weeks < 4 ? 'warn' : 'neutral'}
              />
            </div>
          </Panel>

          <div className="grid gap-5 lg:grid-cols-2">
            {[...byStation.entries()].map(([stationId, stationPoints]) => {
              const ordered = DAY_PARTS.map(
                (part) => stationPoints.find((p) => p.dayPart === part.key) ?? null,
              );
              const forecastTrace = ordered.map((point, index) => ({
                t: DAY_PARTS[index].label,
                v: point ? point.forecast : 0,
              }));
              const supplyLo = Math.min(...ordered.map((p) => (p ? p.supply : 0)));
              const supplyHi = Math.max(...ordered.map((p) => (p ? p.supply : 0)));
              const stationBreaches = stationPoints.filter((p) => p.breach).length;

              return (
                <Panel
                  key={stationId}
                  title={stationPoints[0].stationName}
                  note={
                    stationBreaches === 0
                      ? 'Supply covers the forecast in every part of the day.'
                      : `Forecast exceeds what is free in ${stationBreaches} of four parts.`
                  }
                >
                  <EnvelopeTrace
                    points={forecastTrace}
                    reference={{
                      lo: supplyLo,
                      hi: supplyHi,
                      label: 'machines free',
                    }}
                    height={120}
                    width={520}
                    title={`Forecast rentals against machines free at ${stationPoints[0].stationName}`}
                    className="w-full"
                  />
                  <table className="mt-4 min-w-full tabular">
                    <thead>
                      <tr className="text-left text-theme-xs font-medium text-gray-500 dark:text-gray-400">
                        <th className="pb-1.5 font-normal">Part of day</th>
                        <th className="pb-1.5 text-right font-normal">Forecast</th>
                        <th className="pb-1.5 text-right font-normal">Free</th>
                        <th className="pb-1.5 text-right font-normal">Gap</th>
                      </tr>
                    </thead>
                    <tbody>
                      {DAY_PARTS.map((part) => {
                        const point = stationPoints.find((p) => p.dayPart === part.key);
                        if (!point) return null;
                        const gap = Math.ceil(point.forecast) - point.supply;
                        return (
                          <tr
                            key={part.key}
                            className="border-t border-gray-100 dark:border-gray-800/60"
                          >
                            <td className="py-1.5 text-theme-sm">
                              {part.label}
                              <span className="ml-1.5 font-mono text-[10px] text-gray-400">
                                {String(part.fromHour).padStart(2, '0')}–
                                {String(part.toHour).padStart(2, '0')}
                              </span>
                            </td>
                            <td className="py-1.5 text-right font-mono text-theme-xs">
                              {point.forecast.toFixed(1)}
                            </td>
                            <td className="py-1.5 text-right font-mono text-theme-xs">
                              {point.supply}
                            </td>
                            <td
                              className={`py-1.5 text-right font-mono text-theme-xs ${
                                gap > 0
                                  ? 'font-semibold text-error-600 dark:text-error-300'
                                  : 'text-gray-400'
                              }`}
                            >
                              {gap > 0 ? `−${gap}` : '—'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </Panel>
              );
            })}
          </div>

          <Panel
            title="Rebalancing worklist"
            note="Suggestions, with the arithmetic that produced each one. Moving a machine is a job somebody rides — nothing here moves anything."
          >
            {transfers.length === 0 ? (
              <Empty
                what="Nothing worth moving."
                how="Either no station is short, or the nearest surplus is too far to be worth the ride."
              />
            ) : (
              <ul className="divide-y divide-gray-100 dark:divide-gray-800/60">
                {transfers.map((transfer, index) => (
                  <li
                    key={`${transfer.fromStationId}-${transfer.toStationId}-${index}`}
                    className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-3 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0">
                      <p className="text-theme-sm text-gray-900 dark:text-white">
                        Move{' '}
                        <strong className="font-mono">{transfer.vehicles}</strong>{' '}
                        {transfer.vehicles === 1 ? 'machine' : 'machines'} from{' '}
                        <Link
                          href={`/stations/${transfer.fromStationId}`}
                          className="text-brand-600 hover:underline dark:text-brand-300"
                        >
                          {transfer.fromStationName}
                        </Link>{' '}
                        to{' '}
                        <Link
                          href={`/stations/${transfer.toStationId}`}
                          className="text-brand-600 hover:underline dark:text-brand-300"
                        >
                          {transfer.toStationName}
                        </Link>
                      </p>
                      <p className="mt-0.5 font-mono text-theme-xs text-gray-600 dark:text-gray-400">
                        {transfer.because}
                      </p>
                    </div>
                    <span className="shrink-0 font-mono text-theme-xs text-gray-500 tabular dark:text-gray-400">
                      {transfer.distanceKm === null
                        ? 'distance unknown'
                        : `${transfer.distanceKm.toFixed(1)} km apart`}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </>
      )}
    </div>
  );
}
