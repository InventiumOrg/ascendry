import type { Metadata } from 'next';

import { ActionForm, Field, Submit, inputClass } from '@/components/common/ActionForm';
import { Money } from '@/components/common/Money';
import { Empty, Panel } from '@/components/common/Panel';
import { saveVehicleType } from '@/app/actions/fleet';
import { requireScreenPrincipal } from '@/lib/data-server';
import { canWrite } from '@/lib/roles';
import { listVehicleTypes } from '@/server/vehicles';

export const metadata: Metadata = {
  title: 'Vehicle types · Ascendry',
  description: 'What each kind of machine requires of its rider.',
};

/**
 * The types, which is where the legal facts live.
 *
 * A type carries the licence it requires and the engine size that decides which
 * class — the two things a counter has to get right before anybody rides away.
 * Putting them on the type rather than the machine means a station cannot
 * accidentally rent a 150 cc scooter to somebody licensed for 50 cc because one
 * row was filled in differently.
 */
export default async function VehicleTypesPage() {
  const principal = await requireScreenPrincipal();
  const types = await listVehicleTypes(principal);
  const writes = canWrite(principal);

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-title-sm font-semibold text-gray-900 dark:text-gray-100">
          Vehicle types
        </h1>
        <p className="mt-1 max-w-prose text-sm text-gray-600 dark:text-gray-400">
          A type decides what a rider must hold a licence for, what deposit is
          taken, and — for electric machines — the charge below which it will not
          be offered.
        </p>
      </header>

      <div className="grid gap-5 lg:grid-cols-3">
        <Panel title="The types" className="lg:col-span-2" flush>
          {types.length === 0 ? (
            <Empty
              what="No types yet."
              how="A machine needs a type before it can be added, because the type is what says whether a licence is required."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full tabular">
                <thead className="border-b border-gray-200 dark:border-gray-800">
                  <tr className="text-left text-theme-xs font-medium text-gray-500 dark:text-gray-400">
                    <th className="px-5 py-2.5 font-normal">Name</th>
                    <th className="px-5 py-2.5 font-normal">Class</th>
                    <th className="px-5 py-2.5 font-normal">Power</th>
                    <th className="px-5 py-2.5 font-normal">Licence</th>
                    <th className="px-5 py-2.5 text-right font-normal">Deposit</th>
                    <th className="px-5 py-2.5 text-right font-normal">Helmets</th>
                    <th className="px-5 py-2.5 text-right font-normal">Min charge</th>
                  </tr>
                </thead>
                <tbody>
                  {types.map((type) => (
                    <tr
                      key={type.id}
                      className="border-b border-gray-100 last:border-0 dark:border-gray-800/60"
                    >
                      <td className="px-5 py-2.5 text-theme-sm font-medium text-gray-900 dark:text-white">
                        {type.name}
                        {type.engineCc !== null && (
                          <span className="ml-2 font-mono text-[11px] text-gray-500 dark:text-gray-400">
                            {type.engineCc} cc
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-2.5 text-theme-xs text-gray-600 dark:text-gray-400">
                        {type.class}
                      </td>
                      <td className="px-5 py-2.5 text-theme-xs text-gray-600 dark:text-gray-400">
                        {type.power}
                      </td>
                      <td className="px-5 py-2.5 text-theme-xs">
                        {type.licenceRequired ? (
                          <span className="text-gray-900 dark:text-white">
                            required
                            {type.licenceClass && (
                              <span className="ml-1 font-mono text-[11px] text-gray-500 dark:text-gray-400">
                                class {type.licenceClass}
                              </span>
                            )}
                          </span>
                        ) : (
                          <span className="text-gray-400">none</span>
                        )}
                      </td>
                      <td className="px-5 py-2.5 text-right font-mono text-theme-xs">
                        <Money cents={type.depositCents} />
                      </td>
                      <td className="px-5 py-2.5 text-right font-mono text-theme-xs">
                        {type.helmetCount}
                      </td>
                      <td className="px-5 py-2.5 text-right font-mono text-theme-xs">
                        {type.power === 'electric' ? (
                          `${type.minChargePct}%`
                        ) : (
                          <span className="text-gray-400">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        {writes && (
          <Panel title="Add a type">
            <ActionForm action={saveVehicleType}>
              <div className="space-y-3.5">
                <Field label="Name">
                  <input
                    type="text"
                    name="name"
                    required
                    className={inputClass}
                    placeholder="Honda Vision 110"
                  />
                </Field>
                <Field label="Class">
                  <select name="class" className={inputClass} defaultValue="motorbike">
                    <option value="motorbike">Motorbike / scooter</option>
                    <option value="escooter">Electric scooter</option>
                    <option value="ebike">E-bike</option>
                  </select>
                </Field>
                <Field label="Power">
                  <select name="power" className={inputClass} defaultValue="petrol">
                    <option value="petrol">Petrol</option>
                    <option value="electric">Electric</option>
                  </select>
                </Field>
                <Field label="Engine size" hint="Leave empty for an electric machine.">
                  <input
                    type="number"
                    name="engineCc"
                    min={0}
                    className={inputClass}
                    placeholder="110"
                  />
                </Field>
                <label className="flex items-center gap-2 text-theme-sm text-gray-700 dark:text-gray-300">
                  <input type="checkbox" name="licenceRequired" defaultChecked />
                  <span>A licence is required to ride it</span>
                </label>
                <Field label="Licence class" hint="As written on a Vietnamese licence, e.g. A1.">
                  <input type="text" name="licenceClass" className={inputClass} placeholder="A1" />
                </Field>
                <Field label="Deposit (USD)" hint="Held, not earned. Refunded on return.">
                  <input
                    type="number"
                    name="depositUsd"
                    min={0}
                    step="0.01"
                    className={inputClass}
                    placeholder="150.00"
                  />
                </Field>
                <Field label="Helmets handed out">
                  <input
                    type="number"
                    name="helmetCount"
                    min={0}
                    defaultValue={1}
                    className={inputClass}
                  />
                </Field>
                <Field
                  label="Minimum charge (%)"
                  hint="Electric only: below this it is not offered, however free it looks."
                >
                  <input
                    type="number"
                    name="minChargePct"
                    min={0}
                    max={100}
                    defaultValue={30}
                    className={inputClass}
                  />
                </Field>
                <Submit busy="Adding…">Add type</Submit>
              </div>
            </ActionForm>
          </Panel>
        )}
      </div>
    </div>
  );
}
