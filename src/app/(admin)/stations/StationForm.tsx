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

  return (
    <ActionForm action={saveStation}>
      {editing && <input type="hidden" name="stationId" value={station.id} />}

      <div className="grid gap-x-5 gap-y-4 sm:grid-cols-2">
        <Field label="Name" className="sm:col-span-2">
          <input
            type="text"
            name="name"
            required
            defaultValue={station?.name ?? ''}
            className={inputClass}
            placeholder="District 1 counter"
          />
        </Field>

        <Field label="Street address" className="sm:col-span-2">
          <input
            type="text"
            name="address"
            defaultValue={station?.address ?? ''}
            className={inputClass}
            placeholder="12 Nguyễn Huệ"
          />
        </Field>

        <Field label="Ward">
          <input
            type="text"
            name="ward"
            defaultValue={station?.ward ?? ''}
            className={inputClass}
            placeholder="Bến Nghé"
          />
        </Field>

        <Field label="District">
          <input
            type="text"
            name="district"
            defaultValue={station?.district ?? ''}
            className={inputClass}
            placeholder="District 1"
          />
        </Field>

        <Field label="City">
          <input
            type="text"
            name="city"
            defaultValue={station?.city ?? 'Ho Chi Minh City'}
            className={inputClass}
          />
        </Field>

        <Field label="Country">
          <input
            type="text"
            name="country"
            defaultValue={station?.country ?? 'Vietnam'}
            className={inputClass}
          />
        </Field>

        <Field
          label="Latitude"
          hint="Without a fix, radius zones cannot place an address and the map falls back to the ward."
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

        <Field label="Longitude">
          <input
            type="number"
            name="longitude"
            step="0.000001"
            defaultValue={station?.longitude ?? ''}
            className={inputClass}
            placeholder="106.700980"
          />
        </Field>

        <Field label="Parking slots" hint="How many machines this yard physically holds.">
          <input
            type="number"
            name="capacity"
            min={0}
            defaultValue={station?.capacity ?? 0}
            className={inputClass}
          />
        </Field>

        <Field label="Phone">
          <input
            type="tel"
            name="phone"
            defaultValue={station?.phone ?? ''}
            className={inputClass}
          />
        </Field>

        <Field label="Opens">
          <input
            type="time"
            name="opensAt"
            defaultValue={station?.opensAt ?? '07:00'}
            className={inputClass}
          />
        </Field>

        <Field label="Closes">
          <input
            type="time"
            name="closesAt"
            defaultValue={station?.closesAt ?? '19:00'}
            className={inputClass}
          />
        </Field>
      </div>

      <div className="mt-5">
        <Submit busy="Saving…">{editing ? 'Save station' : 'Add station'}</Submit>
      </div>
    </ActionForm>
  );
}

export default StationForm;
