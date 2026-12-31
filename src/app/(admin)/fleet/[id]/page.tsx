import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { ActionForm, Field, Submit, inputClass } from '@/components/common/ActionForm';
import { Money } from '@/components/common/Money';
import { Empty, Panel, Readout } from '@/components/common/Panel';
import { RentalStatusChip, VehicleStatusChip } from '@/components/common/StatusChip';
import { When } from '@/components/common/When';
import LocationPanel from '@/components/map/LocationPanel';
import { vehiclePins } from '@/components/map/pins';
import { openJob, retire } from '@/app/actions/fleet';
import { requireScreenPrincipal } from '@/lib/data-server';
import { canWrite } from '@/lib/roles';
import { describeReading, trailFor } from '@/server/positions';
import { listRentals } from '@/server/rentals';
import { getVehicle, listMaintenance } from '@/server/vehicles';
import { WEEK_MS } from '@/server/shared';

export const metadata: Metadata = { title: 'Machine · Ascendry' };

/**
 * One machine: where it has been, what it earned, what is wrong with it.
 *
 * The position trace is the point of this screen. A pin says where something is;
 * a trace says whether that is plausible — a scooter that has not moved in four
 * days and a scooter whose tag went quiet four days ago look identical on a map
 * and completely different here.
 */
export default async function VehiclePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const principal = await requireScreenPrincipal();
  const { id } = await params;
  const vehicleId = Number(id);
  if (!Number.isFinite(vehicleId)) notFound();

  const vehicle = await getVehicle(principal, vehicleId);
  if (!vehicle) notFound();

  const t = await getTranslations('admin.fleet');
  const td = await getTranslations('admin.fleet.detail');
  const tJobKind = await getTranslations('admin.fleet.jobKind');
  const tPower = await getTranslations('admin.fleet.power');

  const now = new Date();
  const [trail, rentals, jobs] = await Promise.all([
    trailFor(principal, vehicleId, { since: new Date(now.getTime() - WEEK_MS), limit: 200 }),
    listRentals(principal, { vehicleId, limit: 20 }),
    listMaintenance(principal, {}),
  ]);

  const ownJobs = jobs.filter((job) => job.vehicleId === vehicleId);
  const openJobs = ownJobs.filter((job) => job.closedAt === null);
  const label = vehicle.plate ?? `${vehicle.typeName} #${vehicle.id}`;
  const writes = canWrite(principal);

  // Oldest first, so the line is drawn in the order the machine travelled.
  const ordered = [...trail].reverse();
  const { pins, unplaced } = vehiclePins([vehicle], (v) =>
    describeReading(v.positionSource, v.positionAt, now),
  );
  const polyline = ordered
    .map((position) => [position.latitude, position.longitude] as [number, number]);

  const earned = rentals
    .filter((rental) => rental.status === 'returned')
    .reduce((sum, rental) => sum + rental.priceCents + rental.lateFeeCents, 0);

  const papers = [
    { label: td('registrationLabel'), date: vehicle.registrationExpiresAt },
    { label: td('insuranceLabel'), date: vehicle.insuranceExpiresAt },
  ];

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <nav className="label-cap">
            <Link href="/fleet" className="hover:underline">
              {t('heading')}
            </Link>
          </nav>
          <h1 className="mt-1 flex items-center gap-3 text-title-sm font-semibold text-gray-900 dark:text-gray-100">
            {label}
            <VehicleStatusChip status={vehicle.status} />
          </h1>
          <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
            {vehicle.vin
              ? td.rich('subtitleWithVin', {
                  typeName: vehicle.typeName,
                  power: tPower(vehicle.power),
                  vin: vehicle.vin,
                  station: () => (
                    <Link
                      href={`/stations/${vehicle.homeStationId}`}
                      className="text-brand-600 hover:underline dark:text-brand-300"
                    >
                      {vehicle.stationName}
                    </Link>
                  ),
                })
              : td.rich('subtitleNoVin', {
                  typeName: vehicle.typeName,
                  power: tPower(vehicle.power),
                  station: () => (
                    <Link
                      href={`/stations/${vehicle.homeStationId}`}
                      className="text-brand-600 hover:underline dark:text-brand-300"
                    >
                      {vehicle.stationName}
                    </Link>
                  ),
                })}
          </p>
        </div>
        {writes && (
          <div className="flex gap-2">
            <Link
              href={`/fleet/${vehicle.id}/edit`}
              className="label-cap-sm border border-gray-300 px-4 py-2.5 font-medium hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-white/5"
            >
              {td('edit')}
            </Link>
            {vehicle.status !== 'retired' && (
              <ActionForm action={retire}>
                <input type="hidden" name="vehicleId" value={vehicle.id} />
                <Submit
                  tone="danger"
                  busy={td('retiring')}
                  confirm={td('retireConfirm', { name: label })}
                >
                  {td('retire')}
                </Submit>
              </ActionForm>
            )}
          </div>
        )}
      </header>

      <Panel title={td('readingTitle')}>
        <div className="grid grid-cols-2 gap-x-6 gap-y-6 sm:grid-cols-3 lg:grid-cols-5">
          <Readout
            label={td('distanceLabel')}
            value={`${vehicle.odometerKm.toLocaleString('en-GB')} km`}
            against={td('distanceAgainst')}
          />
          <Readout
            label={vehicle.power === 'electric' ? td('chargeLabel') : td('fuelLabel')}
            value={
              vehicle.power === 'electric'
                ? vehicle.batteryPct === null
                  ? td('unknown')
                  : `${vehicle.batteryPct}%`
                : td('atThePump')
            }
            against={
              vehicle.power === 'electric'
                ? td('fromPositionReading')
                : td('petrolReadNote')
            }
            state={
              vehicle.power === 'electric' &&
              vehicle.batteryPct !== null &&
              vehicle.batteryPct < 30
                ? 'warn'
                : 'neutral'
            }
          />
          <Readout
            label={td('rentalsWord')}
            value={rentals.length}
            against={td('cameBack', {
              count: rentals.filter((r) => r.status === 'returned').length,
            })}
          />
          <Readout
            label={td('earnedLabel')}
            value={<Money cents={earned} short />}
            against={td('earnedAgainst')}
          />
          <Readout
            label={td('lastSeenLabel')}
            value={
              <span className="text-theme-sm">
                {describeReading(vehicle.positionSource, vehicle.positionAt, now)}
              </span>
            }
            against={
              vehicle.tagId ? td('tagAgainst', { tagId: vehicle.tagId }) : td('noTagAgainst')
            }
            state={vehicle.positionAt === null ? 'warn' : 'neutral'}
          />
        </div>
      </Panel>

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <LocationPanel
            title={td('whereBeenTitle')}
            note={
              ordered.length === 0
                ? td('noReadingsNote')
                : td('readingsNote', { count: ordered.length })
            }
            pins={pins}
            unplaced={unplaced}
            trail={polyline.length > 1 ? polyline : undefined}
            height={420}
          />
        </div>

        <div className="space-y-5">
          <Panel title={td('papersTitle')}>
            <ul className="space-y-3">
              {papers.map((paper) => {
                const date = paper.date ? new Date(paper.date) : null;
                const days = date
                  ? Math.round((date.getTime() - now.getTime()) / 86_400_000)
                  : null;
                return (
                  <li key={paper.label}>
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="label-cap">{paper.label}</span>
                      <span className="font-mono text-theme-xs tabular">
                        {date ? <When at={date} mode="date" /> : <span className="text-gray-400">{td('notRecorded')}</span>}
                      </span>
                    </div>
                    {days !== null && (
                      <p
                        className={`mt-0.5 font-mono text-[11px] ${
                          days < 0
                            ? 'text-error-600 dark:text-error-300'
                            : days < 30
                              ? 'text-orange-600 dark:text-orange-300'
                              : 'text-gray-500 dark:text-gray-400'
                        }`}
                      >
                        {days < 0
                          ? td('lapsedAgo', { days: Math.abs(days) })
                          : td('daysLeft', { days })}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          </Panel>

          <Panel
            title={td('workshopTitle')}
            note={openJobs.length > 0 ? td('openJobNote') : undefined}
          >
            {ownJobs.length === 0 ? (
              <p className="text-theme-sm text-gray-600 dark:text-gray-400">
                {td('noJobEver')}
              </p>
            ) : (
              <ul className="space-y-2.5">
                {ownJobs.slice(0, 5).map((job) => (
                  <li key={job.id} className="text-theme-sm">
                    <span
                      className={
                        job.closedAt === null
                          ? 'font-medium text-error-600 dark:text-error-300'
                          : 'text-gray-500 dark:text-gray-400'
                      }
                    >
                      {tJobKind(job.kind)}
                    </span>{' '}
                    <span className="text-gray-600 dark:text-gray-400">{job.reason}</span>
                    <div className="font-mono text-[11px] text-gray-500 dark:text-gray-400">
                      {job.closedAt === null ? (
                        td.rich('openSince', {
                          when: () => <When at={job.openedAt} mode="date" />,
                        })
                      ) : (
                        td.rich('closedDetail', {
                          when: () => <When at={job.closedAt!} mode="date" />,
                          cost: () => <Money cents={job.costCents} />,
                        })
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}

            {writes && vehicle.status !== 'retired' && (
              <ActionForm action={openJob} className="mt-4 border-t border-gray-200 pt-4 dark:border-gray-800">
                <input type="hidden" name="vehicleId" value={vehicle.id} />
                <div className="space-y-3">
                  <Field label={td('openJobLabel')}>
                    <select name="kind" className={inputClass} defaultValue="service">
                      <option value="service">{tJobKind('service')}</option>
                      <option value="repair">{tJobKind('repair')}</option>
                      <option value="tyres">{tJobKind('tyres')}</option>
                      <option value="battery">{tJobKind('battery')}</option>
                      <option value="inspection">{tJobKind('inspection')}</option>
                    </select>
                  </Field>
                  <Field label={td('whatWrongLabel')}>
                    <input
                      type="text"
                      name="reason"
                      className={inputClass}
                      placeholder={td('whatWrongPlaceholder')}
                    />
                  </Field>
                  <label className="flex items-start gap-2 text-theme-sm text-gray-700 dark:text-gray-300">
                    <input type="checkbox" name="startNow" className="mt-1" />
                    <span>
                      {td('takeOffRoadLabel')}
                      <span className="block text-theme-xs text-gray-500 dark:text-gray-400">
                        {td('takeOffRoadHint')}
                      </span>
                    </span>
                  </label>
                  <Submit tone="quiet" busy={td('opening')}>
                    {td('openJobSubmit')}
                  </Submit>
                </div>
              </ActionForm>
            )}
          </Panel>
        </div>
      </div>

      <Panel title={td('rentalsTitle')} flush>
        {rentals.length === 0 ? (
          <Empty what={td('neverOutWhat')} how={td('neverOutHow')} />
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full tabular">
              <thead className="border-b border-gray-200 dark:border-gray-800">
                <tr className="text-left text-theme-xs font-medium text-gray-500 dark:text-gray-400">
                  <th className="px-5 py-2.5 font-normal">{td('colReference')}</th>
                  <th className="px-5 py-2.5 font-normal">{td('colCustomer')}</th>
                  <th className="px-5 py-2.5 font-normal">{td('colOut')}</th>
                  <th className="px-5 py-2.5 font-normal">{td('colBack')}</th>
                  <th className="px-5 py-2.5 font-normal">{td('colState')}</th>
                  <th className="px-5 py-2.5 text-right font-normal">{td('colPriced')}</th>
                </tr>
              </thead>
              <tbody>
                {rentals.map((rental) => (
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
                    <td className="px-5 py-2.5 text-theme-sm text-gray-700 dark:text-gray-300">
                      {rental.customerName}
                    </td>
                    <td className="px-5 py-2.5 text-theme-xs">
                      <When at={rental.startAt} />
                    </td>
                    <td className="px-5 py-2.5 text-theme-xs">
                      <When at={rental.returnedAt ?? rental.dueAt} />
                      {!rental.returnedAt && (
                        <span className="ml-1 text-gray-400">due</span>
                      )}
                    </td>
                    <td className="px-5 py-2.5">
                      <RentalStatusChip status={rental.status} />
                    </td>
                    <td className="px-5 py-2.5 text-right font-mono text-theme-xs">
                      <Money cents={rental.priceCents + rental.lateFeeCents} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {ordered.length > 0 && (
        <Panel
          title={td('positionLedgerTitle')}
          note={td('positionLedgerNote')}
          flush
        >
          <div className="max-h-72 overflow-y-auto">
            <table className="min-w-full tabular">
              <thead className="sticky top-0 border-b border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900">
                <tr className="text-left text-theme-xs font-medium text-gray-500 dark:text-gray-400">
                  <th className="px-5 py-2 font-normal">{td('colRecorded')}</th>
                  <th className="px-5 py-2 font-normal">{td('colSource')}</th>
                  <th className="px-5 py-2 text-right font-normal">{td('colLatitude')}</th>
                  <th className="px-5 py-2 text-right font-normal">{td('colLongitude')}</th>
                  <th className="px-5 py-2 text-right font-normal">{td('colAccuracy')}</th>
                  <th className="px-5 py-2 text-right font-normal">{td('colBattery')}</th>
                </tr>
              </thead>
              <tbody>
                {[...trail].map((position) => (
                  <tr
                    key={position.id}
                    className="border-b border-gray-100 last:border-0 dark:border-gray-800/60"
                  >
                    <td className="px-5 py-2 text-theme-xs">
                      <When at={position.recordedAt} />
                    </td>
                    <td className="px-5 py-2 font-mono text-theme-xs text-gray-600 dark:text-gray-400">
                      {position.source}
                    </td>
                    <td className="px-5 py-2 text-right font-mono text-theme-xs">
                      {position.latitude.toFixed(5)}
                    </td>
                    <td className="px-5 py-2 text-right font-mono text-theme-xs">
                      {position.longitude.toFixed(5)}
                    </td>
                    <td className="px-5 py-2 text-right font-mono text-theme-xs text-gray-500 dark:text-gray-400">
                      {position.accuracyM === null ? '—' : `${position.accuracyM} m`}
                    </td>
                    <td className="px-5 py-2 text-right font-mono text-theme-xs text-gray-500 dark:text-gray-400">
                      {position.batteryPct === null ? '—' : `${position.batteryPct}%`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}
    </div>
  );
}
