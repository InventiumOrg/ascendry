import Link from 'next/link';
import { useTranslations } from 'next-intl';

import { ActionForm, Field, Submit, inputClass } from '@/components/common/ActionForm';
import { Panel } from '@/components/common/Panel';
import { saveVehicle } from '@/app/actions/fleet';
import type { Station } from '@/server/stations';
import type { Vehicle, VehicleType } from '@/server/vehicles';

/**
 * One form for adding and for editing.
 *
 * Two forms would be two places the licence fields could drift apart. The only
 * difference is the hidden id, and what the submit button says.
 */
export function VehicleForm({
  vehicle,
  types,
  stations,
}: {
  /** Absent when adding. */
  vehicle?: Vehicle;
  types: VehicleType[];
  stations: Station[];
}) {
  const editing = vehicle !== undefined;
  const t = useTranslations('admin.fleet.form');
  const tPower = useTranslations('admin.fleet.power');

  return (
    <Panel
      title={editing ? t('editTitle') : t('addTitle')}
      note={editing ? t('editNote') : t('addNote')}
    >
      <ActionForm action={saveVehicle}>
        {editing && <input type="hidden" name="vehicleId" value={vehicle.id} />}

        <div className="grid gap-x-5 gap-y-4 sm:grid-cols-2">
          <Field label={t('typeLabel')} hint={t('typeHint')}>
            <select
              name="typeId"
              required={!editing}
              defaultValue={vehicle?.typeId ?? ''}
              className={inputClass}
            >
              <option value="">{t('chooseType')}</option>
              {types.map((type) => (
                <option key={type.id} value={type.id}>
                  {!type.licenceRequired
                    ? t('typeOptionNone', { name: type.name, power: tPower(type.power) })
                    : type.licenceClass
                      ? t('typeOptionClass', {
                          name: type.name,
                          power: tPower(type.power),
                          licenceClass: type.licenceClass,
                        })
                      : t('typeOptionRequired', { name: type.name, power: tPower(type.power) })}
                </option>
              ))}
            </select>
          </Field>

          <Field label={t('homeStationLabel')}>
            <select
              name="homeStationId"
              required={!editing}
              defaultValue={vehicle?.homeStationId ?? ''}
              className={inputClass}
            >
              <option value="">{t('chooseStation')}</option>
              {stations.map((station) => (
                <option key={station.id} value={station.id}>
                  {station.name}
                </option>
              ))}
            </select>
          </Field>

          <Field label={t('plateLabel')} hint={t('plateHint')}>
            <input
              type="text"
              name="plate"
              defaultValue={vehicle?.plate ?? ''}
              className={inputClass}
              placeholder="59F1-234.56"
            />
          </Field>

          <Field label={t('vinLabel')}>
            <input
              type="text"
              name="vin"
              defaultValue={vehicle?.vin ?? ''}
              className={inputClass}
            />
          </Field>

          <Field label={t('odometerLabel')}>
            <input
              type="number"
              name="odometerKm"
              min={0}
              defaultValue={vehicle?.odometerKm ?? 0}
              className={inputClass}
            />
          </Field>

          <Field label={t('tagLabel')} hint={t('tagHint')}>
            <input
              type="text"
              name="tagId"
              defaultValue={vehicle?.tagId ?? ''}
              className={inputClass}
            />
          </Field>

          <Field label={t('registrationLabel')}>
            <input
              type="date"
              name="registrationExpiresAt"
              defaultValue={vehicle?.registrationExpiresAt ?? ''}
              className={inputClass}
            />
          </Field>

          <Field label={t('insuranceLabel')}>
            <input
              type="date"
              name="insuranceExpiresAt"
              defaultValue={vehicle?.insuranceExpiresAt ?? ''}
              className={inputClass}
            />
          </Field>

          <Field label={t('noteLabel')} className="sm:col-span-2">
            <textarea
              name="note"
              rows={2}
              defaultValue={vehicle?.note ?? ''}
              className={inputClass}
              placeholder={t('notePlaceholder')}
            />
          </Field>
        </div>

        <div className="mt-5 flex items-center gap-3">
          <Submit busy={t('saving')}>{editing ? t('save') : t('addSubmit')}</Submit>
          <Link
            href={editing ? `/fleet/${vehicle.id}` : '/fleet'}
            className="label-cap-sm px-2 py-2.5 text-gray-600 hover:underline dark:text-gray-400"
          >
            {t('cancel')}
          </Link>
        </div>
      </ActionForm>
    </Panel>
  );
}

export default VehicleForm;
