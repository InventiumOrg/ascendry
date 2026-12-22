import Link from 'next/link';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { Empty, Panel, Readout } from '@/components/common/Panel';
import { When } from '@/components/common/When';
import { EnvelopeTrace } from '@/components/trace/EnvelopeTrace';
import { requireScreenPrincipal } from '@/lib/data-server';
import { DAY_PARTS, demandVsSupply, rebalance } from '@/server/capacity';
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
 *
 * The method sentence and the four day-part names are read from
 * `admin.dashboard.demand.*` rather than from `capacity.ts`. `FORECAST_METHOD`
 * there is also the `method` field of the demand API's JSON — a contract with
 * whoever reads it, not a string to translate — and `DAY_PARTS` is keyed by
 * `key`, which is what the lookup below uses.
 */
export default async function DemandDashboard({
  searchParams,
}: {
  searchParams: Promise<{ day?: string }>;
}) {
  const principal = await requireScreenPrincipal();
  const t = await getTranslations('admin.dashboard.demand');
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
          <h1 className="text-title-sm font-semibold text-gray-900 dark:text-gray-100">
            {t('heading')}
          </h1>
          <p className="mt-1 max-w-prose text-sm text-gray-600 dark:text-gray-400">
            {t.rich('methodFor', {
              method: t('method'),
              weeks,
              day: () => <When at={target} mode="weekday" className="font-medium" />,
              n: () => <strong className="font-mono">{weeks}</strong>,
            })}
          </p>
        </div>
        <form className="flex items-end gap-2">
          <label className="block">
            <span className="label-cap">{t('dayLabel')}</span>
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
            {t('look')}
          </button>
        </form>
      </header>

      {points.length === 0 ? (
        <Panel>
          <Empty
            what={t('emptyWhat')}
            how={
              stations.length === 0 ? t('emptyHowNoStations') : t('emptyHowNoHistory')
            }
          />
        </Panel>
      ) : (
        <>
          <Panel title={t('shortfallTitle')}>
            <div className="grid grid-cols-2 gap-6 sm:grid-cols-4">
              <Readout
                label={t('partsShort')}
                value={breaches.length}
                against={t('partsShortAgainst', { total: points.length })}
                state={breaches.length === 0 ? 'good' : 'breach'}
              />
              <Readout
                label={t('machinesShort')}
                value={
                  breaches.length === 0
                    ? 0
                    : Math.max(...breaches.map((b) => Math.ceil(b.forecast) - b.supply))
                }
                against={t('machinesShortAgainst')}
                state={breaches.length === 0 ? 'good' : 'warn'}
              />
              <Readout
                label={t('transfersSuggested')}
                value={transfers.length}
                against={transfers.length === 0 ? t('transfersNone') : t('transfersSome')}
              />
              <Readout
                label={t('historyBehind')}
                value={t('historyValue', { weeks })}
                against={weeks < 4 ? t('historyThin') : t('historyEnough')}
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
                t: t(`dayPart.${DAY_PARTS[index].key}`),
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
                      ? t('stationCovered')
                      : t('stationBreached', { count: stationBreaches })
                  }
                >
                  <EnvelopeTrace
                    points={forecastTrace}
                    reference={{
                      lo: supplyLo,
                      hi: supplyHi,
                      label: t('machinesFree'),
                    }}
                    height={120}
                    width={520}
                    title={t('stationAlt', { station: stationPoints[0].stationName })}
                    className="w-full"
                  />
                  <table className="mt-4 min-w-full tabular">
                    <thead>
                      <tr className="text-left text-theme-xs font-medium text-gray-500 dark:text-gray-400">
                        <th className="pb-1.5 font-normal">{t('colPartOfDay')}</th>
                        <th className="pb-1.5 text-right font-normal">{t('colForecast')}</th>
                        <th className="pb-1.5 text-right font-normal">{t('colFree')}</th>
                        <th className="pb-1.5 text-right font-normal">{t('colGap')}</th>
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
                              {t(`dayPart.${part.key}`)}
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

          <Panel title={t('worklistTitle')} note={t('worklistNote')}>
            {transfers.length === 0 ? (
              <Empty what={t('worklistEmptyWhat')} how={t('worklistEmptyHow')} />
            ) : (
              <ul className="divide-y divide-gray-100 dark:divide-gray-800/60">
                {transfers.map((transfer, index) => (
                  <li
                    key={`${transfer.fromStationId}-${transfer.toStationId}-${index}`}
                    className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-3 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0">
                      <p className="text-theme-sm text-gray-900 dark:text-white">
                        {t.rich('move', {
                          vehicles: transfer.vehicles,
                          n: () => <strong className="font-mono">{transfer.vehicles}</strong>,
                          from: () => (
                            <Link
                              href={`/stations/${transfer.fromStationId}`}
                              className="text-brand-600 hover:underline dark:text-brand-300"
                            >
                              {transfer.fromStationName}
                            </Link>
                          ),
                          to: () => (
                            <Link
                              href={`/stations/${transfer.toStationId}`}
                              className="text-brand-600 hover:underline dark:text-brand-300"
                            >
                              {transfer.toStationName}
                            </Link>
                          ),
                        })}
                      </p>
                      <p className="mt-0.5 font-mono text-theme-xs text-gray-600 dark:text-gray-400">
                        {transfer.because}
                      </p>
                    </div>
                    <span className="shrink-0 font-mono text-theme-xs text-gray-500 tabular dark:text-gray-400">
                      {transfer.distanceKm === null
                        ? t('distanceUnknown')
                        : t('distanceApart', { km: transfer.distanceKm.toFixed(1) })}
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
