import type { Metadata } from 'next';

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
        <h1 className="text-title-sm font-semibold text-gray-900 dark:text-gray-100">Rates</h1>
        <p className="mt-1 max-w-prose text-sm text-gray-600 dark:text-gray-400">
          A quote takes the cheapest combination the card allows — a six-day
          rental is offered the weekly price if that is less. A rate of nothing
          means that duration is <strong>not offered</strong>, not that it is free.
        </p>
      </header>

      <div className="grid gap-5 lg:grid-cols-3">
        <Panel
          title="The card"
          note="Station rates beat tenant-wide ones; among equals, the latest start date in force wins."
          className="lg:col-span-2"
          flush
        >
          {ordered.length === 0 ? (
            <Empty
              what="Nothing is priced."
              how="Until a type has a rate, a booking for it cannot be quoted and will be refused with “nothing has priced this type”."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full tabular">
                <thead className="border-b border-gray-200 dark:border-gray-800">
                  <tr className="text-left text-theme-xs font-medium text-gray-500 dark:text-gray-400">
                    <th className="px-5 py-2.5 font-normal">Type</th>
                    <th className="px-5 py-2.5 font-normal">Applies to</th>
                    <th className="px-5 py-2.5 text-right font-normal">Hour</th>
                    <th className="px-5 py-2.5 text-right font-normal">Day</th>
                    <th className="px-5 py-2.5 text-right font-normal">Week</th>
                    <th className="px-5 py-2.5 text-right font-normal">Late / h</th>
                    <th className="px-5 py-2.5 font-normal">In force from</th>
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
                            <span className="italic">every station</span>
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
                              <span className="text-gray-400" title="Not offered">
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
                              not yet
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
            title="Add a rate"
            note="Rates are added, never edited: a rental already quoted keeps the price it was given."
          >
            <ActionForm action={saveRatePlan}>
              <div className="space-y-3.5">
                <Field label="Type">
                  <select name="vehicleTypeId" required className={inputClass} defaultValue="">
                    <option value="">Choose a type</option>
                    {types.map((type) => (
                      <option key={type.id} value={type.id}>
                        {type.name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field
                  label="Station"
                  hint="Leave on every station for a tenant-wide rate."
                >
                  <select name="stationId" className={inputClass} defaultValue="">
                    <option value="">Every station</option>
                    {stations.map((station) => (
                      <option key={station.id} value={station.id}>
                        {station.name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Per hour (USD)" hint="Leave at zero if hourly is not offered.">
                  <input
                    type="number"
                    name="hourlyUsd"
                    min={0}
                    step="0.01"
                    defaultValue="0"
                    className={inputClass}
                  />
                </Field>
                <Field label="Per day (USD)">
                  <input
                    type="number"
                    name="dailyUsd"
                    min={0}
                    step="0.01"
                    defaultValue="0"
                    className={inputClass}
                  />
                </Field>
                <Field label="Per week (USD)">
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
                  label="Late fee per hour (USD)"
                  hint="Capped at one day's rate for each whole day late, so a forgotten machine does not accrue forever."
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
                <Submit busy="Adding…">Add rate</Submit>
              </div>
            </ActionForm>
          </Panel>
        )}
      </div>
    </div>
  );
}
