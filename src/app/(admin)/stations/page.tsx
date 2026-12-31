import Link from 'next/link';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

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
  const t = await getTranslations('admin.stations.list');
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
        <h1 className="text-title-sm font-semibold text-gray-900 dark:text-gray-100">
          {t('heading')}
        </h1>
        <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
          {t('intro', { stations: stations.length, zones: zones.length })}
        </p>
      </header>

      <Panel title={t('capacityTitle')}>
        <div className="grid grid-cols-2 gap-6 sm:grid-cols-4">
          <Readout
            label={t('stationsLabel')}
            value={stations.length}
            against={t('stationsAgainst', { count: pins.length })}
            state={unplaced.length === 0 ? 'good' : 'warn'}
          />
          <Readout
            label={t('parkedLabel')}
            value={vehicles.filter((v) => v.status !== 'retired').length}
            against={t('parkedAgainst', {
              slots: stations.reduce((sum, s) => sum + s.capacity, 0),
            })}
          />
          <Readout
            label={t('zonesLabel')}
            value={zones.length}
            against={t('zonesAgainst', {
              count: zones.filter((z) => z.feeCents === 0).length,
            })}
          />
          <Readout
            label={t('noFixLabel')}
            value={stations.filter((s) => s.latitude === null).length}
            against={t('noFixAgainst')}
            state={stations.every((s) => s.latitude !== null) ? 'good' : 'warn'}
          />
        </div>
      </Panel>

      <LocationPanel
        pins={pins}
        unplaced={unplaced}
        height={360}
        title={t('mapTitle')}
        note={t('mapNote')}
      />

      <div className="grid gap-5 lg:grid-cols-3">
        <Panel title={t('listTitle')} className="lg:col-span-2" flush>
          {stations.length === 0 ? (
            <Empty what={t('emptyWhat')} how={t('emptyHow')} />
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
                            .join(', ') || t('noAddress')}
                        </p>
                        <p className="mt-1 font-mono text-[11px] text-gray-500 tabular dark:text-gray-400">
                          {station.opensAt}–{station.closesAt}
                          {station.phone && ` · ${station.phone}`}
                          {own.length > 0 && ` · ${t('zoneCount', { count: own.length })}`}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <div className="label-cap">{t('parked')}</div>
                        <div className="mt-0.5 font-mono text-theme-sm font-semibold tabular text-gray-900 dark:text-white">
                          {here}
                          <span className="text-gray-400"> / {station.capacity || '—'}</span>
                        </div>
                        {station.capacity > 0 && here > station.capacity && (
                          <div className="mt-0.5 text-[11px] text-error-600 dark:text-error-300">
                            {t('overCapacity')}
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
          <Panel title={t('addTitle')}>
            <StationForm />
          </Panel>
        )}
      </div>
    </div>
  );
}
