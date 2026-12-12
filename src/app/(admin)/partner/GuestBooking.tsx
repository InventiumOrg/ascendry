'use client';

import Link from 'next/link';
import { useState } from 'react';

import { ActionForm, Field, Submit, inputClass } from '@/components/common/ActionForm';
import { Money } from '@/components/common/Money';
import { bookForGuest } from '@/app/actions/book';

type StationOption = { id: number; name: string };
type TypeOption = { id: number; stationId: number; name: string; available: number };

/**
 * A hotel desk booking a machine for a guest.
 *
 * `partnerId` is submitted but is **not trusted**: the action checks it against
 * the partner the signed-in person actually speaks for, because a form field is
 * something a browser can change and commission going to the wrong hotel is a
 * money bug.
 *
 * Only the dates and who the guest is are asked for. A desk clerk is not going
 * to choose a flow or a delivery zone — the guest pays at the station and brings
 * their documents, which is what the station is already set up for.
 */
export function GuestBooking({
  partnerId,
  stations,
  types,
  from,
  to,
}: {
  partnerId: number;
  stations: StationOption[];
  types: TypeOption[];
  from: string;
  to: string;
}) {
  const [stationId, setStationId] = useState<number | ''>(stations[0]?.id ?? '');
  const forStation = types.filter((type) => type.stationId === stationId);

  if (stations.length === 0) {
    return (
      <p className="text-theme-sm text-gray-600 dark:text-gray-400">
        You are not linked to any station, so there is nothing to book. An admin
        links a partner to its stations under Partners.
      </p>
    );
  }

  return (
    <ActionForm
      action={bookForGuest}
      onDone={(result) =>
        result.ok ? (
          <div className="mt-4 border border-success-200 bg-success-25 p-3.5 dark:border-success-900/60 dark:bg-success-500/10">
            <p className="text-theme-sm font-medium text-gray-900 dark:text-white">
              Asked for. Reference <span className="font-mono">{result.reference}</span>.
            </p>
            <p className="mt-1.5 text-theme-xs text-gray-700 dark:text-gray-300">
              Tell your guest to bring their ID card and driving licence, and to
              quote this reference.{' '}
              <Money cents={result.priceCents} /> due at the station.
            </p>
            <Link
              href={`/r/${result.reference}`}
              className="label-cap-sm mt-2.5 inline-block text-brand-600 hover:underline dark:text-brand-300"
            >
              Open the booking
            </Link>
          </div>
        ) : null
      }
    >
      <input type="hidden" name="partnerId" value={partnerId} />
      <input type="hidden" name="pickup" value="station" />

      <div className="space-y-3.5">
        <Field label="Station">
          <select
            name="stationId"
            required
            value={stationId}
            onChange={(event) => setStationId(Number(event.target.value))}
            className={inputClass}
          >
            {stations.map((station) => (
              <option key={station.id} value={station.id}>
                {station.name}
              </option>
            ))}
          </select>
        </Field>

        <Field
          label="Machine"
          hint={
            forStation.length === 0
              ? 'Nothing free at this station for the dates above. Change the dates and check again.'
              : undefined
          }
        >
          <select name="vehicleTypeId" required className={inputClass} defaultValue="">
            <option value="">Choose a machine</option>
            {forStation.map((type) => (
              <option key={type.id} value={type.id}>
                {type.name} · {type.available} free
              </option>
            ))}
          </select>
        </Field>

        <div className="grid gap-3.5 sm:grid-cols-2">
          <Field label="From">
            <input
              type="datetime-local"
              name="startAt"
              required
              defaultValue={from}
              className={inputClass}
            />
          </Field>
          <Field label="Back by">
            <input
              type="datetime-local"
              name="dueAt"
              required
              defaultValue={to}
              className={inputClass}
            />
          </Field>
        </div>

        <Field label="Guest's name">
          <input type="text" name="name" required className={inputClass} />
        </Field>
        <Field label="Guest's phone" hint="How the station reaches them.">
          <input type="tel" name="phone" required className={inputClass} />
        </Field>
        <Field label="Email" hint="Optional.">
          <input type="email" name="email" className={inputClass} />
        </Field>
        <Field label="Note for the station" hint="Optional.">
          <input
            type="text"
            name="note"
            className={inputClass}
            placeholder="Room 402, checking out Friday"
          />
        </Field>

        <Submit busy="Booking…" className="w-full">
          Book for the guest
        </Submit>
      </div>
    </ActionForm>
  );
}

export default GuestBooking;
