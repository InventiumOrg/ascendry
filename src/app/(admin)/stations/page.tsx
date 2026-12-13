import Link from 'next/link';
import type { Metadata } from 'next';

import { Empty, Panel, Readout } from '@/components/common/Panel';
import LocationPanel from '@/components/map/LocationPanel';
import { stationPins } from '@/components/map/pins';
import { requireScreenPrincipal } from '@/lib/data-server';
import { canWrite } from '@/lib/roles';
import { listStations, listZones } from '@/server/stations';
import { listVehicles } from '@/server/vehicles';

import StationForm from './StationForm';

export const metadata: Metadata = {
  title: 'Stations · Ascendry',
  description: 'Where machines live, and how far each one delivers.',
};

export default async function StationsPage() {
  const principal = await requireScreenPrincipal();
  const [stations, vehicles, zones] = await Promise.all([
    listStations(principal),
    listVehicles(principal),
    listZones(principal),
  ]);

  const { pins, unplaced } = stationPins(stations);
  const writes = canWrite(principal);
  const parked = (stationId: number) =>
    vehicles.filter((v) => v.homeStationId === stationId && v.status !== 'retired').length;

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-title-sm font-semibold text-gray-900 dark:text-gray-100">Stations</h1>
        <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
          {stations.length} {stations.length === 1 ? 'station' : 'stations'}, {zones.length}{' '}
          delivery {zones.length === 1 ? 'zone' : 'zones'} between them.
        </p>
      </header>

      <Panel title="Capacity">
        <div className="grid grid-cols-2 gap-6 sm:grid-cols-4">
          <Readout
            label="Stations"
            value={stations.length}
            against={`${pins.length} can be placed on a map`}
            state={unplaced.length === 0 ? 'good' : 'warn'}
          />
          <Readout
            label="Machines parked"
            value={vehicles.filter((v) => v.status !== 'retired').length}
            against={`against ${stations.reduce((sum, s) => sum + s.capacity, 0)} slots`}
          />
          <Readout
            label="Delivery zones"
            value={zones.length}
            against={`${zones.filter((z) => z.feeCents === 0).length} free of charge`}
          />
          <Readout
            label="Without a fix"
            value={stations.filter((s) => s.latitude === null).length}
            against="radius zones cannot place an address"
            state={stations.every((s) => s.latitude !== null) ? 'good' : 'warn'}
          />
        </div>
      </Panel>

      <LocationPanel
        pins={pins}
        unplaced={unplaced}
        height={360}
        title="Where they are"
        note="A station with no coordinates is placed at its ward, and the map says so rather than pretending to street level."
      />

      <div className="grid gap-5 lg:grid-cols-3">
        <Panel title="The stations" className="lg:col-span-2" flush>
          {stations.length === 0 ? (
            <Empty
              what="No stations yet."
              how="A station is where machines live and where rentals start. Add the first one on the right."
            />
          ) : (
            <ul className="divide-y divide-gray-100 dark:divide-gray-800/60">
              {stations.map((station) => {
                const own = zones.filter((zone) => zone.stationId === station.id);
                const here = parked(station.id);
                return (
                  <li key={station.id} className="px-5 py-4">
                    <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
                      <div className="min-w-0">
                        <Link
                          href={`/stations/${station.id}`}
                          className="text-theme-sm font-medium text-brand-600 hover:underline dark:text-brand-300"
                        >
                          {station.name}
                        </Link>
                        <p className="mt-0.5 text-theme-xs text-gray-600 dark:text-gray-400">
                          {[station.address, station.ward, station.district, station.city]
                            .filter(Boolean)
                            .join(', ') || 'No address recorded'}
                        </p>
                        <p className="mt-1 font-mono text-[11px] text-gray-500 tabular dark:text-gray-400">
                          {station.opensAt}–{station.closesAt}
                          {station.phone && ` · ${station.phone}`}
                          {own.length > 0 &&
                            ` · ${own.length} ${own.length === 1 ? 'zone' : 'zones'}`}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <div className="label-cap">Parked</div>
                        <div className="mt-0.5 font-mono text-theme-sm font-semibold tabular text-gray-900 dark:text-white">
                          {here}
                          <span className="text-gray-400"> / {station.capacity || '—'}</span>
                        </div>
                        {station.capacity > 0 && here > station.capacity && (
                          <div className="mt-0.5 text-[11px] text-error-600 dark:text-error-300">
                            over capacity
                          </div>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>

        {writes && (
          <Panel title="Add a station">
            <StationForm />
          </Panel>
        )}
      </div>
    </div>
  );
}
