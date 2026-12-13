import Link from 'next/link';
import type { Metadata } from 'next';

import { Panel, Readout } from '@/components/common/Panel';
import { When } from '@/components/common/When';
import LocationPanel from '@/components/map/LocationPanel';
import { stationPins, vehiclePins } from '@/components/map/pins';
import { requireScreenPrincipal } from '@/lib/data-server';
import { describeReading, sourceMix } from '@/server/positions';
import { listRentals } from '@/server/rentals';
import { listStations } from '@/server/stations';
import { listVehicles } from '@/server/vehicles';
import { DAY_MS, WEEK_MS } from '@/server/shared';

export const metadata: Metadata = {
  title: 'Fleet console · Ascendry',
  description: 'What is out, what is late, and where every machine last reported.',
};

/** A tile: one count and what it counts, with its state as a coloured edge. */
function Tile({
  n,
  label,
  tone,
  href,
}: {
  n: number;
  label: string;
  tone: 'brand' | 'success' | 'warning' | 'error';
  href: string;
}) {
  const bar = {
    brand: 'bg-brand-500',
    success: 'bg-success-500',
    warning: 'bg-warning-500',
    error: 'bg-error-500',
  }[tone];
  return (
    <Link
      href={href}
      className="card-surface flex items-center gap-3.5 px-5 py-4 transition-shadow hover:shadow-theme-lg"
    >
      <span className={`h-10 w-1 shrink-0 rounded-full ${bar}`} />
      <span className="min-w-0">
        <span className="block text-title-sm font-bold text-gray-900 tabular dark:text-gray-100">
          {n}
        </span>
        <span className="mt-0.5 block truncate text-theme-sm text-gray-500 dark:text-gray-400">
          {label}
        </span>
      </span>
    </Link>
  );
}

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
  const [vehicles, stations, mix, out] = await Promise.all([
    listVehicles(principal),
    listStations(principal),
    sourceMix(principal, new Date(now.getTime() - WEEK_MS)),
    listRentals(principal, { status: 'out', limit: 60 }),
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

  // The board is ranked by when a machine is due back, soonest first, so the
  // row that needs somebody is the row at the top. Alphabetical would bury it.
  const board = [...out].sort((a, b) => a.dueAt.getTime() - b.dueAt.getTime());
  const position = new Map(vehicles.map((v) => [v.id, v]));
  const free = live.filter((v) => v.status === 'available').length;
  const shop = live.filter((v) => v.status === 'maintenance').length;
  const overdue = board.filter((r) => r.dueAt.getTime() < now.getTime()).length;

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-title-sm font-semibold text-gray-900 dark:text-gray-100">
            Fleet console
          </h1>
          <p className="mt-1 text-theme-sm text-gray-500 dark:text-gray-400">
            {fleet.pins.length} of {live.length} machines have a position to draw.
            {freshest && (
              <>
                {' '}
                Newest reading <When at={freshest} />.
              </>
            )}
          </p>
        </div>
        <nav className="flex gap-2">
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
              className={`btn-label border px-3.5 py-2 ${
                option.key === show
                  ? 'border-brand-500 bg-brand-500 text-white shadow-theme-sm'
                  : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-100 dark:border-gray-700 dark:bg-transparent dark:text-gray-300 dark:hover:bg-white/5'
              }`}
            >
              {option.label}
            </Link>
          ))}
        </nav>
      </header>

      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
        <Tile n={free} label="Free to rent" tone="success" href="/fleet" />
        <Tile n={board.length} label="On the road" tone="brand" href="/rentals/out" />
        <Tile n={overdue} label="Overdue now" tone="error" href="/rentals/overdue" />
        <Tile n={shop} label="In the shop" tone="warning" href="/fleet/maintenance" />
      </div>

      {/* The console proper: what is out down the left, where it is on the
          right. One card, because a reader comparing a row against a pin
          should not be crossing a gap between two containers. */}
      <section className="card-surface overflow-hidden">
        <div className="grid lg:grid-cols-[344px_minmax(0,1fr)]">
          <div className="flex max-h-[620px] flex-col border-b border-gray-200 lg:border-r lg:border-b-0 dark:border-gray-800">
            <header className="flex items-baseline justify-between gap-3 px-5 py-4">
              <h2 className="text-theme-xl font-semibold text-gray-900 dark:text-gray-100">
                On the road
              </h2>
              <span className="text-theme-sm text-gray-500 tabular dark:text-gray-400">
                {board.length} {board.length === 1 ? 'machine' : 'machines'}
              </span>
            </header>
            {board.length === 0 ? (
              <div className="px-5 pb-6">
                <p className="text-theme-sm font-semibold text-gray-900 dark:text-gray-100">
                  Nothing is out.
                </p>
                <p className="mt-1 text-theme-sm text-gray-500 dark:text-gray-400">
                  Every machine is at a station, in the shop, or retired. Hand one
                  out and it appears here.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-gray-200 overflow-y-auto dark:divide-gray-800">
                {board.map((r) => {
                  const late = r.dueAt.getTime() < now.getTime();
                  const span = r.dueAt.getTime() - r.startAt.getTime();
                  const gone = now.getTime() - r.startAt.getTime();
                  const pct = span <= 0 ? 100 : Math.min(100, Math.max(2, (gone / span) * 100));
                  const soon = !late && r.dueAt.getTime() - now.getTime() < 2 * 60 * 60 * 1000;
                  const bar = late ? 'bg-error-500' : soon ? 'bg-warning-500' : 'bg-brand-500';
                  const ink = late
                    ? 'text-error-600 dark:text-error-400'
                    : soon
                      ? 'text-warning-600 dark:text-warning-400'
                      : 'text-gray-500 dark:text-gray-400';
                  const v = r.vehicleId === null ? undefined : position.get(r.vehicleId);
                  return (
                    <li key={r.id}>
                      <Link
                        href={`/rentals/${r.id}`}
                        className="block px-5 py-3.5 transition-colors hover:bg-gray-50 dark:hover:bg-white/5"
                      >
                        <div className="flex items-baseline justify-between gap-3">
                          <span className="truncate text-theme-sm font-semibold text-gray-900 tabular dark:text-gray-100">
                            {r.plate ?? r.vehicleTypeName}
                          </span>
                          <span className={`shrink-0 text-theme-xs font-semibold ${ink}`}>
                            {late ? 'Overdue ' : 'Due '}
                            <When at={r.dueAt} />
                          </span>
                        </div>
                        <div className="mt-0.5 truncate text-theme-xs text-gray-500 dark:text-gray-400">
                          {r.customerName} · {r.reference} · {r.stationName}
                        </div>
                        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-gray-200 dark:bg-white/10">
                          <span
                            className={`block h-full rounded-full ${bar}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <div className="mt-1.5 text-theme-xs text-gray-500 dark:text-gray-400">
                          {v
                            ? describeReading(v.positionSource, v.positionAt, now)
                            : 'No machine assigned yet'}
                        </div>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="min-w-0">
            <LocationPanel
              pins={pins}
              unplaced={unplaced}
              height={620}
              note="A machine with no reading is absent, never drawn at its home station: where it belongs is not where it is."
            />
          </div>
        </div>
      </section>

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
    </div>
  );
}
