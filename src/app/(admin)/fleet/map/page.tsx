import Link from 'next/link';
import type { Metadata } from 'next';

import { Panel, Readout } from '@/components/common/Panel';
import { When } from '@/components/common/When';
import LocationPanel from '@/components/map/LocationPanel';
import { stationPins, vehiclePins } from '@/components/map/pins';
import { requireScreenPrincipal } from '@/lib/data-server';
import { describeReading, sourceMix } from '@/server/positions';
import { listStations } from '@/server/stations';
import { listVehicles } from '@/server/vehicles';
import { DAY_MS, WEEK_MS } from '@/server/shared';

export const metadata: Metadata = {
  title: 'Map · Phoenix',
  description: 'The fleet and the stations, as the position ledger has them.',
};

/**
 * The fleet on a map, with everything the map cannot show said in words.
 *
 * Two readings sit above it and neither is decoration: how many machines have
 * never reported a position, and how many last reported over a day ago. A map
 * is a claim about the present, and those two counts are the size of the part
 * of the fleet the claim does not cover.
 */
export default async function FleetMapPage({
  searchParams,
}: {
  searchParams: Promise<{ show?: string }>;
}) {
  const principal = await requireScreenPrincipal();
  const params = await searchParams;
  const show = params.show === 'stations' ? 'stations' : 'all';

  const now = new Date();
  const [vehicles, stations, mix] = await Promise.all([
    listVehicles(principal),
    listStations(principal),
    sourceMix(principal, new Date(now.getTime() - WEEK_MS)),
  ]);

  const live = vehicles.filter((v) => v.status !== 'retired');
  const station = stationPins(stations);
  const fleet = vehiclePins(live, (v) =>
    describeReading(v.positionSource, v.positionAt, now),
  );

  const pins = show === 'stations' ? station.pins : [...station.pins, ...fleet.pins];
  const unplaced =
    show === 'stations' ? station.unplaced : [...station.unplaced, ...fleet.unplaced];

  const never = live.filter((v) => v.positionAt === null).length;
  const stale = live.filter(
    (v) => v.positionAt !== null && now.getTime() - v.positionAt.getTime() > DAY_MS,
  ).length;
  const freshest = live
    .map((v) => v.positionAt)
    .filter((at): at is Date => at !== null)
    .sort((a, b) => b.getTime() - a.getTime())[0];
  const measured = mix.find((m) => m.source === 'magnet_tag')?.readings ?? 0;
  const readings = mix.reduce((sum, m) => sum + m.readings, 0);

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-title-sm font-bold text-gray-900 dark:text-white">Map</h1>
          <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
            {fleet.pins.length} of {live.length} machines have a position to draw.
            {freshest && (
              <>
                {' '}
                Newest reading <When at={freshest} className="font-mono" />.
              </>
            )}
          </p>
        </div>
        <nav className="flex gap-1.5">
          {(
            [
              { key: 'all', label: 'Fleet and stations' },
              { key: 'stations', label: 'Stations only' },
            ] as const
          ).map((option) => (
            <Link
              key={option.key}
              href={`/fleet/map?show=${option.key}`}
              aria-current={option.key === show ? 'page' : undefined}
              className={`label-cap-sm border px-3 py-2 font-medium ${
                option.key === show
                  ? 'border-brand-500 bg-brand-500 text-white'
                  : 'border-gray-300 text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/5'
              }`}
            >
              {option.label}
            </Link>
          ))}
        </nav>
      </header>

      <Panel title="What this map does not know">
        <div className="grid grid-cols-2 gap-6 sm:grid-cols-4">
          <Readout
            label="Never reported"
            value={never}
            against={`of ${live.length} machines`}
            state={never === 0 ? 'good' : 'warn'}
          />
          <Readout
            label="Quiet over a day"
            value={stale}
            against="last reading older than 24 h"
            state={stale === 0 ? 'good' : 'warn'}
          />
          <Readout
            label="Measured by a tag"
            value={readings === 0 ? '—' : `${Math.round((measured / readings) * 100)}%`}
            against={`${measured} of ${readings} readings this week`}
            state={measured === 0 ? 'warn' : 'good'}
          />
          <Readout
            label="Stations placed"
            value={station.pins.length}
            against={`of ${stations.length}`}
            state={station.unplaced.length === 0 ? 'good' : 'warn'}
          />
        </div>
      </Panel>

      <LocationPanel
        pins={pins}
        unplaced={unplaced}
        height={620}
        note="A machine with no reading is absent, never drawn at its home station: where it belongs is not where it is."
      />
    </div>
  );
}
