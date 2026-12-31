import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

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
  const t = await getTranslations('admin.fleet.types');
  const tClass = await getTranslations('admin.fleet.vehicleClass');
  const tPower = await getTranslations('admin.fleet.power');
  const types = await listVehicleTypes(principal);
  const writes = canWrite(principal);

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-title-sm font-semibold text-gray-900 dark:text-gray-100">
          {t('heading')}
        </h1>
        <p className="mt-1 max-w-prose text-sm text-gray-600 dark:text-gray-400">
          {t('intro')}
        </p>
      </header>

      <div className="grid gap-5 lg:grid-cols-3">
        <Panel title={t('panelTitle')} className="lg:col-span-2" flush>
          {types.length === 0 ? (
            <Empty what={t('emptyWhat')} how={t('emptyHow')} />
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full tabular">
                <thead className="border-b border-gray-200 dark:border-gray-800">
                  <tr className="text-left text-theme-xs font-medium text-gray-500 dark:text-gray-400">
                    <th className="px-5 py-2.5 font-normal">{t('colName')}</th>
                    <th className="px-5 py-2.5 font-normal">{t('colClass')}</th>
                    <th className="px-5 py-2.5 font-normal">{t('colPower')}</th>
                    <th className="px-5 py-2.5 font-normal">{t('colLicence')}</th>
                    <th className="px-5 py-2.5 text-right font-normal">{t('colDeposit')}</th>
                    <th className="px-5 py-2.5 text-right font-normal">{t('colHelmets')}</th>
                    <th className="px-5 py-2.5 text-right font-normal">{t('colMinCharge')}</th>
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
                        {tClass(type.class)}
                      </td>
                      <td className="px-5 py-2.5 text-theme-xs text-gray-600 dark:text-gray-400">
                        {tPower(type.power)}
                      </td>
                      <td className="px-5 py-2.5 text-theme-xs">
                        {type.licenceRequired ? (
                          <span className="text-gray-900 dark:text-white">
                            {t('licenceRequired')}
                            {type.licenceClass && (
                              <span className="ml-1 font-mono text-[11px] text-gray-500 dark:text-gray-400">
                                {t('licenceClass', { licenceClass: type.licenceClass })}
                              </span>
                            )}
                          </span>
                        ) : (
                          <span className="text-gray-400">{t('licenceNone')}</span>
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
          <Panel title={t('addTitle')}>
            <ActionForm action={saveVehicleType}>
              <div className="space-y-3.5">
                <Field label={t('nameLabel')}>
                  <input
                    type="text"
                    name="name"
                    required
                    className={inputClass}
                    placeholder={t('namePlaceholder')}
                  />
                </Field>
                <Field label={t('classLabel')}>
                  <select name="class" className={inputClass} defaultValue="motorbike">
                    <option value="motorbike">{tClass('motorbike')}</option>
                    <option value="escooter">{tClass('escooter')}</option>
                    <option value="ebike">{tClass('ebike')}</option>
                  </select>
                </Field>
                <Field label={t('powerLabel')}>
                  <select name="power" className={inputClass} defaultValue="petrol">
                    <option value="petrol">{tPower('petrol')}</option>
                    <option value="electric">{tPower('electric')}</option>
                  </select>
                </Field>
                <Field label={t('engineSizeLabel')} hint={t('engineSizeHint')}>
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
                  <span>{t('licenceRequiredCheckbox')}</span>
                </label>
                <Field label={t('licenceClassLabel')} hint={t('licenceClassHint')}>
                  <input type="text" name="licenceClass" className={inputClass} placeholder="A1" />
                </Field>
                <Field label={t('depositLabel')} hint={t('depositHint')}>
                  <input
                    type="number"
                    name="depositUsd"
                    min={0}
                    step="0.01"
                    className={inputClass}
                    placeholder="150.00"
                  />
                </Field>
                <Field label={t('helmetsLabel')}>
                  <input
                    type="number"
                    name="helmetCount"
                    min={0}
                    defaultValue={1}
                    className={inputClass}
                  />
                </Field>
                <Field label={t('minChargeLabel')} hint={t('minChargeHint')}>
                  <input
                    type="number"
                    name="minChargePct"
                    min={0}
                    max={100}
                    defaultValue={30}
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
