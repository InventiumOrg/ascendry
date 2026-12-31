import { useTranslations } from 'next-intl';

import { ActionForm, Field, Submit, inputClass } from '@/components/common/ActionForm';
import { saveStation } from '@/app/actions/fleet';
import type { Station } from '@/server/stations';

/**
 * A station's details, including the coordinates that decide whether it can be
 * drawn and whether delivery distance can be computed at all.
 *
 * The coordinate fields say what is lost without them rather than being marked
 * optional and left at that: without a fix, a radius zone cannot place an
 * address, and the station falls back to its ward on the map.
 */
export function StationForm({ station }: { station?: Station }) {
  const editing = station !== undefined;
  const t = useTranslations('admin.stations.form');

  return (
    <ActionForm action={saveStation}>
      {editing && <input type="hidden" name="stationId" value={station.id} />}

      <div className="grid gap-x-5 gap-y-4 sm:grid-cols-2">
        <Field label={t('nameLabel')} className="sm:col-span-2">
          <input
            type="text"
            name="name"
            required
            defaultValue={station?.name ?? ''}
            className={inputClass}
            placeholder={t('namePlaceholder')}
          />
        </Field>

        <Field label={t('addressLabel')} className="sm:col-span-2">
          <input
            type="text"
            name="address"
            defaultValue={station?.address ?? ''}
            className={inputClass}
            placeholder={t('addressPlaceholder')}
          />
        </Field>

        <Field label={t('wardLabel')}>
          <input
            type="text"
            name="ward"
            defaultValue={station?.ward ?? ''}
            className={inputClass}
            placeholder={t('wardPlaceholder')}
          />
        </Field>

        <Field label={t('districtLabel')}>
          <input
            type="text"
            name="district"
            defaultValue={station?.district ?? ''}
            className={inputClass}
            placeholder={t('districtPlaceholder')}
          />
        </Field>

        <Field label={t('cityLabel')}>
          <input
            type="text"
            name="city"
            defaultValue={station?.city ?? 'Ho Chi Minh City'}
            className={inputClass}
          />
        </Field>

        <Field label={t('countryLabel')}>
          <input
            type="text"
            name="country"
            defaultValue={station?.country ?? 'Vietnam'}
            className={inputClass}
          />
        </Field>

        <Field
          label={t('latitudeLabel')}
          hint={t('latitudeHint')}
        >
          <input
            type="number"
            name="latitude"
            step="0.000001"
            defaultValue={station?.latitude ?? ''}
            className={inputClass}
            placeholder="10.776530"
          />
        </Field>

        <Field label={t('longitudeLabel')}>
          <input
            type="number"
            name="longitude"
            step="0.000001"
            defaultValue={station?.longitude ?? ''}
            className={inputClass}
            placeholder="106.700980"
          />
        </Field>

        <Field label={t('slotsLabel')} hint={t('slotsHint')}>
          <input
            type="number"
            name="capacity"
            min={0}
            defaultValue={station?.capacity ?? 0}
            className={inputClass}
          />
        </Field>

        <Field label={t('phoneLabel')}>
          <input
            type="tel"
            name="phone"
            defaultValue={station?.phone ?? ''}
            className={inputClass}
          />
        </Field>

        <Field label={t('opensLabel')}>
          <input
            type="time"
            name="opensAt"
            defaultValue={station?.opensAt ?? '07:00'}
            className={inputClass}
          />
        </Field>

        <Field label={t('closesLabel')}>
          <input
            type="time"
            name="closesAt"
            defaultValue={station?.closesAt ?? '19:00'}
            className={inputClass}
          />
        </Field>
      </div>

      <div className="mt-5">
        <Submit busy={t('saving')}>{editing ? t('save') : t('add')}</Submit>
      </div>
    </ActionForm>
  );
}

export default StationForm;
