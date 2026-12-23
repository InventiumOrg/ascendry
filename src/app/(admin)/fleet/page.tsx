import Link from 'next/link';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { Empty, Panel } from '@/components/common/Panel';
import { VehicleStatusChip } from '@/components/common/StatusChip';
import { When } from '@/components/common/When';
import { canWrite } from '@/lib/roles';
import { requireScreenPrincipal } from '@/lib/data-server';
import { describeReading } from '@/server/positions';
import { listStations } from '@/server/stations';
import { listVehicleTypes, listVehicles } from '@/server/vehicles';

export const metadata: Metadata = {
  title: 'Vehicles · Ascendry',
  description: 'Every machine, where it was last seen, and what put it there.',
};

/**
 * The fleet list.
 *
 * Every row carries where the machine was last seen **and what reported it** —
 * not because provenance is interesting, but because a position from a tag and a
 * position typed in by staff three days ago are different kinds of claim, and a
 * table that prints them identically teaches people to trust the weaker one.
 */
export default async function FleetPage({
  searchParams,
}: {
  searchParams: Promise<{ station?: string; type?: string; status?: string; q?: string }>;
}) {
  const principal = await requireScreenPrincipal();
  const tHeading = await getTranslations('admin.fleet');
  const t = await getTranslations('admin.fleet.list');
  const tStatus = await getTranslations('admin.status.vehicle');
  const tPower = await getTranslations('admin.fleet.power');
  const params = await searchParams;

  const filter = {
    stationId: params.station ? Number(params.station) : undefined,
    typeId: params.type ? Number(params.type) : undefined,
    status: params.status || undefined,
    search: params.q || undefined,
  };

  const [vehicles, stations, types] = await Promise.all([
    listVehicles(principal, filter),
    listStations(principal),
    listVehicleTypes(principal),
  ]);

  const now = new Date();
  const writes = canWrite(principal);

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-title-sm font-semibold text-gray-900 dark:text-gray-100">
            {tHeading('heading')}
          </h1>
          <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
            {filter.stationId || filter.typeId || filter.status || filter.search
              ? t('listNoteFiltered', { count: vehicles.length })
              : t('listNoteAll', { count: vehicles.length })}
          </p>
        </div>
        <div className="flex gap-2">
          <Link
            href="/fleet/map"
            className="label-cap-sm border border-gray-300 px-4 py-2.5 font-medium hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-white/5"
          >
            {t('map')}
          </Link>
          {writes && (
            <Link
              href="/fleet/new"
              className="label-cap-sm bg-brand-500 px-4 py-2.5 font-medium text-white hover:bg-brand-600"
            >
              {t('addMachine')}
            </Link>
          )}
        </div>
      </header>

      <Panel flush>
        <form className="flex flex-wrap items-end gap-3 border-b border-gray-200 px-5 py-4 dark:border-gray-800">
          <label className="block">
            <span className="label-cap">{t('searchLabel')}</span>
            <input
              type="search"
              name="q"
              defaultValue={params.q ?? ''}
              placeholder={t('searchPlaceholder')}
              className="mt-1.5 w-48 border border-gray-300 px-3 py-2 text-theme-sm dark:border-gray-700 dark:bg-gray-900 dark:text-white"
            />
          </label>
          <label className="block">
            <span className="label-cap">{t('stationLabel')}</span>
            <select
              name="station"
              defaultValue={params.station ?? ''}
              className="mt-1.5 border border-gray-300 px-3 py-2 text-theme-sm dark:border-gray-700 dark:bg-gray-900 dark:text-white"
            >
              <option value="">{t('any')}</option>
              {stations.map((station) => (
                <option key={station.id} value={station.id}>
                  {station.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="label-cap">{t('typeLabel')}</span>
            <select
              name="type"
              defaultValue={params.type ?? ''}
              className="mt-1.5 border border-gray-300 px-3 py-2 text-theme-sm dark:border-gray-700 dark:bg-gray-900 dark:text-white"
            >
              <option value="">{t('any')}</option>
              {types.map((type) => (
                <option key={type.id} value={type.id}>
                  {type.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="label-cap">{t('stateLabel')}</span>
            <select
              name="status"
              defaultValue={params.status ?? ''}
              className="mt-1.5 border border-gray-300 px-3 py-2 text-theme-sm dark:border-gray-700 dark:bg-gray-900 dark:text-white"
            >
              <option value="">{t('any')}</option>
              <option value="available">{tStatus('available')}</option>
              <option value="reserved">{tStatus('reserved')}</option>
              <option value="rented">{tStatus('rented')}</option>
              <option value="in_transit">{tStatus('in_transit')}</option>
              <option value="maintenance">{tStatus('maintenance')}</option>
              <option value="retired">{tStatus('retired')}</option>
            </select>
          </label>
          <button
            type="submit"
            className="label-cap-sm border border-gray-300 px-4 py-2.5 font-medium hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-white/5"
          >
            {t('filter')}
          </button>
          {(params.q || params.station || params.type || params.status) && (
            <Link
              href="/fleet"
              className="label-cap-sm px-2 py-2.5 text-gray-500 hover:underline dark:text-gray-400"
            >
              {t('clear')}
            </Link>
          )}
        </form>

        {vehicles.length === 0 ? (
          <Empty what={t('emptyWhat')} how={t('emptyHow')} />
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full tabular">
              <thead className="border-b border-gray-200 dark:border-gray-800">
                <tr className="text-left text-theme-xs font-medium text-gray-500 dark:text-gray-400">
                  <th className="px-5 py-2.5 font-normal">{t('colPlate')}</th>
                  <th className="px-5 py-2.5 font-normal">{t('colType')}</th>
                  <th className="px-5 py-2.5 font-normal">{t('colHome')}</th>
                  <th className="px-5 py-2.5 font-normal">{t('colState')}</th>
                  <th className="px-5 py-2.5 text-right font-normal">{t('colDistance')}</th>
                  <th className="px-5 py-2.5 text-right font-normal">{t('colCharge')}</th>
                  <th className="px-5 py-2.5 font-normal">{t('colLastSeen')}</th>
                </tr>
              </thead>
              <tbody>
                {vehicles.map((vehicle) => (
                  <tr
                    key={vehicle.id}
                    className="border-b border-gray-100 last:border-0 dark:border-gray-800/60"
                  >
                    <td className="px-5 py-2.5 text-theme-sm">
                      <Link
                        href={`/fleet/${vehicle.id}`}
                        className="font-medium text-brand-600 hover:underline dark:text-brand-300"
                      >
                        {vehicle.plate ?? (
                          <span className="text-gray-500 italic dark:text-gray-400">
                            {t('noPlate', { id: vehicle.id })}
                          </span>
                        )}
                      </Link>
                      {vehicle.tagId && (
                        <span className="ml-2 font-mono text-[10px] text-gray-400">
                          {t('tag', { tagId: vehicle.tagId })}
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-2.5 text-theme-sm text-gray-700 dark:text-gray-300">
                      {vehicle.typeName}
                    </td>
                    <td className="px-5 py-2.5 text-theme-xs text-gray-600 dark:text-gray-400">
                      {vehicle.stationName}
                    </td>
                    <td className="px-5 py-2.5">
                      <VehicleStatusChip status={vehicle.status} />
                    </td>
                    <td className="px-5 py-2.5 text-right font-mono text-theme-xs">
                      {vehicle.odometerKm.toLocaleString('en-GB')} km
                    </td>
                    <td className="px-5 py-2.5 text-right font-mono text-theme-xs">
                      {vehicle.power === 'electric' ? (
                        vehicle.batteryPct === null ? (
                          <span className="text-gray-400">{t('unknown')}</span>
                        ) : (
                          <span
                            className={
                              vehicle.batteryPct < 30
                                ? 'text-error-600 dark:text-error-300'
                                : ''
                            }
                          >
                            {vehicle.batteryPct}%
                          </span>
                        )
                      ) : (
                        <span className="text-gray-400">{tPower('petrol')}</span>
                      )}
                    </td>
                    <td className="px-5 py-2.5 font-mono text-theme-xs text-gray-600 dark:text-gray-400">
                      {vehicle.positionAt === null ? (
                        <span className="text-orange-600 dark:text-orange-300">
                          {t('neverReported')}
                        </span>
                      ) : (
                        describeReading(vehicle.positionSource, vehicle.positionAt, now)
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}
