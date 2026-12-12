import Link from 'next/link';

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

  return (
    <Panel
      title={editing ? 'Edit this machine' : 'Add a machine'}
      note={
        editing
          ? 'Changing the home station changes which staff can see it, and which station’s rates price it.'
          : 'A machine needs a type and a home station. Everything else can be filled in later.'
      }
    >
      <ActionForm action={saveVehicle}>
        {editing && <input type="hidden" name="vehicleId" value={vehicle.id} />}

        <div className="grid gap-x-5 gap-y-4 sm:grid-cols-2">
          <Field
            label="Type"
            hint="Decides the licence required and the deposit taken."
          >
            <select
              name="typeId"
              required={!editing}
              defaultValue={vehicle?.typeId ?? ''}
              className={inputClass}
            >
              <option value="">Choose a type</option>
              {types.map((type) => (
                <option key={type.id} value={type.id}>
                  {type.name} · {type.power}
                  {type.licenceRequired ? ` · licence ${type.licenceClass || 'required'}` : ''}
                </option>
              ))}
            </select>
          </Field>

          <Field label="Home station">
            <select
              name="homeStationId"
              required={!editing}
              defaultValue={vehicle?.homeStationId ?? ''}
              className={inputClass}
            >
              <option value="">Choose a station</option>
              {stations.map((station) => (
                <option key={station.id} value={station.id}>
                  {station.name}
                </option>
              ))}
            </select>
          </Field>

          <Field
            label="Plate"
            hint="Leave empty for a machine that does not carry one. Empty is not a plate, and two of them are not the same plate."
          >
            <input
              type="text"
              name="plate"
              defaultValue={vehicle?.plate ?? ''}
              className={inputClass}
              placeholder="59F1-234.56"
            />
          </Field>

          <Field label="VIN or frame number">
            <input
              type="text"
              name="vin"
              defaultValue={vehicle?.vin ?? ''}
              className={inputClass}
            />
          </Field>

          <Field label="Distance now (km)">
            <input
              type="number"
              name="odometerKm"
              min={0}
              defaultValue={vehicle?.odometerKm ?? 0}
              className={inputClass}
            />
          </Field>

          <Field
            label="Magnet tag id"
            hint="The id the tag reports. Without one, positions have to be entered by staff."
          >
            <input
              type="text"
              name="tagId"
              defaultValue={vehicle?.tagId ?? ''}
              className={inputClass}
            />
          </Field>

          <Field label="Registration expires">
            <input
              type="date"
              name="registrationExpiresAt"
              defaultValue={vehicle?.registrationExpiresAt ?? ''}
              className={inputClass}
            />
          </Field>

          <Field label="Insurance expires">
            <input
              type="date"
              name="insuranceExpiresAt"
              defaultValue={vehicle?.insuranceExpiresAt ?? ''}
              className={inputClass}
            />
          </Field>

          <Field label="Note" className="sm:col-span-2">
            <textarea
              name="note"
              rows={2}
              defaultValue={vehicle?.note ?? ''}
              className={inputClass}
              placeholder="Scratch on the left panel, recorded before it went out"
            />
          </Field>
        </div>

        <div className="mt-5 flex items-center gap-3">
          <Submit busy="Saving…">{editing ? 'Save' : 'Add machine'}</Submit>
          <Link
            href={editing ? `/fleet/${vehicle.id}` : '/fleet'}
            className="label-cap-sm px-2 py-2.5 text-gray-600 hover:underline dark:text-gray-400"
          >
            Cancel
          </Link>
        </div>
      </ActionForm>
    </Panel>
  );
}

export default VehicleForm;
