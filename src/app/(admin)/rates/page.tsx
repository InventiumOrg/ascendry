import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { ActionForm, Field, Submit, inputClass } from '@/components/common/ActionForm';
import { Money } from '@/components/common/Money';
import { Empty, Panel } from '@/components/common/Panel';
import { When } from '@/components/common/When';
import { saveRatePlan } from '@/app/actions/fleet';
import { requireScreenPrincipal } from '@/lib/data-server';
import { canPrice } from '@/lib/roles';
import { listRatePlans } from '@/server/pricing';
import { listStations } from '@/server/stations';
import { listVehicleTypes } from '@/server/vehicles';

export const metadata: Metadata = {
  title: 'Rates · Ascendry',
  description: 'What each type costs by the hour, the day and the week.',
};

/**
 * The rate card.
 *
 * Two rules are printed on this screen because both surprise people: a rate of
 * nothing means **not offered**, never free; and adding a rate does not reprice
 * a rental that has already been quoted. The second is why rates are added
 * rather than edited — the plan a rental was priced under has to stay readable
 * after the card moves on.
 */
export default async function RatesPage() {
  const principal = await requireScreenPrincipal();
  const t = await getTranslations('admin.rates');
  const [plans, types, stations] = await Promise.all([
    listRatePlans(principal),
    listVehicleTypes(principal),
    listStations(principal),
  ]);

  const prices = canPrice(principal);
  const now = new Date();

  // Station-specific plans beat tenant-wide ones, so they read first.
  const ordered = [...plans].sort((a, b) => {
    if (a.vehicleTypeName !== b.vehicleTypeName) {
      return a.vehicleTypeName.localeCompare(b.vehicleTypeName);
    }
    if (a.stationId === null && b.stationId !== null) return 1;
    if (a.stationId !== null && b.stationId === null) return -1;
    return b.effectiveFrom.getTime() - a.effectiveFrom.getTime();
  });

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-title-sm font-semibold text-gray-900 dark:text-gray-100">
          {t('heading')}
        </h1>
        <p className="mt-1 max-w-prose text-sm text-gray-600 dark:text-gray-400">
          {t.rich('intro', { b: (chunks) => <strong>{chunks}</strong> })}
        </p>
      </header>

      <div className="grid gap-5 lg:grid-cols-3">
        <Panel
          title={t('cardTitle')}
          note={t('cardNote')}
          className="lg:col-span-2"
          flush
        >
          {ordered.length === 0 ? (
            <Empty what={t('emptyWhat')} how={t('emptyHow')} />
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full tabular">
                <thead className="border-b border-gray-200 dark:border-gray-800">
                  <tr className="text-left text-theme-xs font-medium text-gray-500 dark:text-gray-400">
                    <th className="px-5 py-2.5 font-normal">{t('colType')}</th>
                    <th className="px-5 py-2.5 font-normal">{t('colApplies')}</th>
                    <th className="px-5 py-2.5 text-right font-normal">{t('colHour')}</th>
                    <th className="px-5 py-2.5 text-right font-normal">{t('colDay')}</th>
                    <th className="px-5 py-2.5 text-right font-normal">{t('colWeek')}</th>
                    <th className="px-5 py-2.5 text-right font-normal">{t('colLate')}</th>
                    <th className="px-5 py-2.5 font-normal">{t('colFrom')}</th>
                  </tr>
                </thead>
                <tbody>
                  {ordered.map((plan) => {
                    const future = plan.effectiveFrom > now;
                    return (
                      <tr
                        key={plan.id}
                        className={`border-b border-gray-100 last:border-0 dark:border-gray-800/60 ${
                          future ? 'opacity-60' : ''
                        }`}
                      >
                        <td className="px-5 py-2.5 text-theme-sm font-medium text-gray-900 dark:text-white">
                          {plan.vehicleTypeName}
                        </td>
                        <td className="px-5 py-2.5 text-theme-xs text-gray-600 dark:text-gray-400">
                          {plan.stationName ?? (
                            <span className="italic">{t('everyStation')}</span>
                          )}
                        </td>
                        {(
                          [
                            plan.hourlyCents,
                            plan.dailyCents,
                            plan.weeklyCents,
                            plan.lateFeeCentsPerHour,
                          ] as const
                        ).map((cents, index) => (
                          <td
                            key={index}
                            className="px-5 py-2.5 text-right font-mono text-theme-xs"
                          >
                            {cents === 0 ? (
                              <span className="text-gray-400" title={t('notOffered')}>
                                —
                              </span>
                            ) : (
                              <Money cents={cents} />
                            )}
                          </td>
                        ))}
                        <td className="px-5 py-2.5 font-mono text-theme-xs text-gray-600 dark:text-gray-400">
                          <When at={plan.effectiveFrom} mode="date" />
                          {future && (
                            <span className="ml-1.5 label-cap !text-orange-600 dark:!text-orange-300">
                              {t('notYet')}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        {prices && (
          <Panel
            title={t('addTitle')}
            note={t('addNote')}
          >
            <ActionForm action={saveRatePlan}>
              <div className="space-y-3.5">
                <Field label={t('typeLabel')}>
                  <select name="vehicleTypeId" required className={inputClass} defaultValue="">
                    <option value="">{t('chooseType')}</option>
                    {types.map((type) => (
                      <option key={type.id} value={type.id}>
                        {type.name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field
                  label={t('stationLabel')}
                  hint={t('stationHint')}
                >
                  <select name="stationId" className={inputClass} defaultValue="">
                    <option value="">{t('everyStationOption')}</option>
                    {stations.map((station) => (
                      <option key={station.id} value={station.id}>
                        {station.name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label={t('hourlyLabel')} hint={t('hourlyHint')}>
                  <input
                    type="number"
                    name="hourlyUsd"
                    min={0}
                    step="0.01"
                    defaultValue="0"
                    className={inputClass}
                  />
                </Field>
                <Field label={t('dailyLabel')}>
                  <input
                    type="number"
                    name="dailyUsd"
                    min={0}
                    step="0.01"
                    defaultValue="0"
                    className={inputClass}
                  />
                </Field>
                <Field label={t('weeklyLabel')}>
                  <input
                    type="number"
                    name="weeklyUsd"
                    min={0}
                    step="0.01"
                    defaultValue="0"
                    className={inputClass}
                  />
                </Field>
                <Field
                  label={t('lateLabel')}
                  hint={t('lateHint')}
                >
                  <input
                    type="number"
                    name="lateFeeUsd"
                    min={0}
                    step="0.01"
                    defaultValue="0"
                    className={inputClass}
                  />
                </Field>
                <Submit busy={t('adding')}>{t('addSubmit')}</Submit>
              </div>
            </ActionForm>
          </Panel>
        )}
      </div>
    </div>
  );
}
