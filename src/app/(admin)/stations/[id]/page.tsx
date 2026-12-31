import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { ActionForm, Field, Submit, inputClass } from '@/components/common/ActionForm';
import { Money } from '@/components/common/Money';
import { Empty, Panel, Readout } from '@/components/common/Panel';
import { VehicleStatusChip } from '@/components/common/StatusChip';
import LocationPanel from '@/components/map/LocationPanel';
import { stationPins, vehiclePins } from '@/components/map/pins';
import { addZone, removeZone } from '@/app/actions/fleet';
import { requireScreenPrincipal } from '@/lib/data-server';
import { canWrite } from '@/lib/roles';
import { describeReading } from '@/server/positions';
import { listRentals } from '@/server/rentals';
import { getStation, listZones } from '@/server/stations';
import { listVehicles } from '@/server/vehicles';

import StationForm from '../StationForm';

export const metadata: Metadata = { title: 'Station · Ascendry' };

/**
 * One station: its machines, its delivery zones, its trade.
 *
 * The zones are the interesting part. "Free if it is near the station" is not a
 * code branch here — it is a zone row whose fee is nothing, which is why the
 * free radius can be changed by whoever runs the station rather than by whoever
 * deploys the software.
 */
export default async function StationPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const principal = await requireScreenPrincipal();
  const t = await getTranslations('admin.stations.detail');
  const { id } = await params;
  const stationId = Number(id);
  if (!Number.isFinite(stationId)) notFound();

  const station = await getStation(principal, stationId);
  if (!station) notFound();

  const now = new Date();
  const [zones, vehicles, rentals] = await Promise.all([
    listZones(principal, stationId),
    listVehicles(principal, { stationId }),
    listRentals(principal, { stationId, limit: 100 }),
  ]);

  const live = vehicles.filter((v) => v.status !== 'retired');
  const writes = canWrite(principal);

  const stationPin = stationPins([station]);
  const fleetPins = vehiclePins(live, (v) =>
    describeReading(v.positionSource, v.positionAt, now),
  );

  // Smallest radius first, then the ward lists — the order `zoneFor` resolves
  // them in, so the screen reads the way the pricing works.
  const ordered = [...zones].sort((a, b) => {
    if (a.radiusM !== null && b.radiusM !== null) return a.radiusM - b.radiusM;
    if (a.radiusM !== null) return -1;
    if (b.radiusM !== null) return 1;
    return a.name.localeCompare(b.name);
  });

  const out = rentals.filter((r) => r.status === 'out').length;
  const revenue = rentals
    .filter((r) => r.status === 'returned')
    .reduce((sum, r) => sum + r.priceCents + r.lateFeeCents, 0);

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <nav className="label-cap">
            <Link href="/stations" className="hover:underline">
              {t('breadcrumb')}
            </Link>
          </nav>
          <h1 className="mt-1 text-title-sm font-semibold text-gray-900 dark:text-gray-100">
            {station.name}
          </h1>
          <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
            {[station.address, station.ward, station.district, station.city]
              .filter(Boolean)
              .join(', ') || t('noAddress')}{' '}
            · {station.opensAt}–{station.closesAt}
            {station.phone && (
              <>
                {' · '}
                <a
                  href={`tel:${station.phone}`}
                  className="font-mono text-brand-600 hover:underline dark:text-brand-300"
                >
                  {station.phone}
                </a>
              </>
            )}
          </p>
        </div>
        <Link
          href={`/fleet?station=${station.id}`}
          className="label-cap-sm border border-gray-300 px-4 py-2.5 font-medium hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-white/5"
        >
          {t('itsMachines')}
        </Link>
      </header>

      <Panel title={t('readingTitle')}>
        <div className="grid grid-cols-2 gap-6 sm:grid-cols-3 lg:grid-cols-5">
          <Readout
            label={t('parkedHere')}
            value={live.length}
            against={
              station.capacity > 0
                ? t('parkedHereAgainst', { capacity: station.capacity })
                : t('noSlotCount')
            }
            state={station.capacity > 0 && live.length > station.capacity ? 'breach' : 'neutral'}
          />
          <Readout
            label={t('freeToRent')}
            value={live.filter((v) => v.status === 'available').length}
            against={t('freeToRentAgainst')}
          />
          <Readout label={t('outFromHere')} value={out} against={t('outFromHereAgainst')} />
          <Readout
            label={t('offTheRoad')}
            value={live.filter((v) => v.status === 'maintenance').length}
            against={t('offTheRoadAgainst')}
          />
          <Readout
            label={t('earned')}
            value={<Money cents={revenue} short />}
            against={t('earnedAgainst', {
              count: rentals.filter((r) => r.status === 'returned').length,
            })}
          />
        </div>
      </Panel>

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <LocationPanel
            pins={[...stationPin.pins, ...fleetPins.pins]}
            unplaced={[...stationPin.unplaced, ...fleetPins.unplaced]}
            height={400}
            title={t('mapTitle')}
            note={t('mapNote')}
          />
        </div>

        <Panel
          title={t('zonesTitle')}
          note={t('zonesNote')}
        >
          {ordered.length === 0 ? (
            <Empty what={t('zonesEmptyWhat')} how={t('zonesEmptyHow')} />
          ) : (
            <ul className="space-y-3">
              {ordered.map((zone) => (
                <li
                  key={zone.id}
                  className="flex items-start justify-between gap-3 border-b border-gray-100 pb-3 last:border-0 last:pb-0 dark:border-gray-800/60"
                >
                  <div className="min-w-0">
                    <p className="text-theme-sm font-medium text-gray-900 dark:text-white">
                      {zone.name}
                      {zone.feeCents === 0 && (
                        <span className="ml-2 label-cap !text-success-600 dark:!text-success-300">
                          {t('free')}
                        </span>
                      )}
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] text-gray-600 tabular dark:text-gray-400">
                      {zone.radiusM !== null
                        ? t('within', { km: (zone.radiusM / 1000).toFixed(1) })
                        : zone.wards.length > 0
                          ? zone.wards.join(', ')
                          : t('nothingDefined')}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <span className="font-mono text-theme-xs tabular">
                      <Money cents={zone.feeCents} />
                    </span>
                    {writes && (
                      <ActionForm action={removeZone} className="mt-1">
                        <input type="hidden" name="zoneId" value={zone.id} />
                        <input type="hidden" name="stationId" value={station.id} />
                        <button
                          type="submit"
                          className="label-cap !text-error-600 hover:underline dark:!text-error-300"
                        >
                          {t('remove')}
                        </button>
                      </ActionForm>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}

          {writes && (
            <ActionForm
              action={addZone}
              className="mt-5 border-t border-gray-200 pt-4 dark:border-gray-800"
            >
              <input type="hidden" name="stationId" value={station.id} />
              <div className="space-y-3">
                <Field label={t('zoneNameLabel')}>
                  <input
                    type="text"
                    name="name"
                    required
                    className={inputClass}
                    placeholder={t('zoneNamePlaceholder')}
                  />
                </Field>
                <Field
                  label={t('radiusLabel')}
                  hint={t('radiusHint')}
                >
                  <input
                    type="number"
                    name="radiusKm"
                    min={0}
                    step="0.1"
                    className={inputClass}
                    placeholder="2.5"
                  />
                </Field>
                <Field label={t('wardsLabel')} hint={t('wardsHint')}>
                  <input
                    type="text"
                    name="wards"
                    className={inputClass}
                    placeholder={t('wardsPlaceholder')}
                  />
                </Field>
                <Field
                  label={t('feeLabel')}
                  hint={t('feeHint')}
                >
                  <input
                    type="number"
                    name="feeUsd"
                    min={0}
                    step="0.01"
                    defaultValue="0"
                    className={inputClass}
                  />
                </Field>
                <Submit tone="quiet" busy={t('addingZone')}>
                  {t('addZone')}
                </Submit>
              </div>
            </ActionForm>
          )}
        </Panel>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <Panel title={t('machinesTitle')} className="lg:col-span-2" flush>
          {live.length === 0 ? (
            <Empty what={t('machinesEmptyWhat')} how={t('machinesEmptyHow')} />
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full tabular">
                <thead className="border-b border-gray-200 dark:border-gray-800">
                  <tr className="text-left text-theme-xs font-medium text-gray-500 dark:text-gray-400">
                    <th className="px-5 py-2.5 font-normal">{t('colPlate')}</th>
                    <th className="px-5 py-2.5 font-normal">{t('colType')}</th>
                    <th className="px-5 py-2.5 font-normal">{t('colState')}</th>
                    <th className="px-5 py-2.5 font-normal">{t('colLastSeen')}</th>
                  </tr>
                </thead>
                <tbody>
                  {live.map((vehicle) => (
                    <tr
                      key={vehicle.id}
                      className="border-b border-gray-100 last:border-0 dark:border-gray-800/60"
                    >
                      <td className="px-5 py-2.5 text-theme-sm">
                        <Link
                          href={`/fleet/${vehicle.id}`}
                          className="font-medium text-brand-600 hover:underline dark:text-brand-300"
                        >
                          {vehicle.plate ?? `#${vehicle.id}`}
                        </Link>
                      </td>
                      <td className="px-5 py-2.5 text-theme-xs text-gray-600 dark:text-gray-400">
                        {vehicle.typeName}
                      </td>
                      <td className="px-5 py-2.5">
                        <VehicleStatusChip status={vehicle.status} />
                      </td>
                      <td className="px-5 py-2.5 font-mono text-theme-xs text-gray-600 dark:text-gray-400">
                        {describeReading(vehicle.positionSource, vehicle.positionAt, now)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        {writes && (
          <Panel title={t('editTitle')}>
            <StationForm station={station} />
          </Panel>
        )}
      </div>
    </div>
  );
}
