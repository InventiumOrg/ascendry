'use client';

import Link from 'next/link';
import { useState } from 'react';

import { ActionForm, Field, Submit, inputClass } from '@/components/common/ActionForm';
import { Money } from '@/components/common/Money';
import { book } from '@/app/actions/book';
import { useFlag } from '@/hooks/useFlag';
import type { Zone } from '@/server/stations';

type TypeOption = {
  id: number;
  name: string;
  licenceRequired: boolean;
  licenceClass: string;
  depositCents: number;
  power: string;
  available: number;
};

/**
 * The booking form, and the two choices that decide what the customer must bring.
 *
 * Pre-paying online is behind the `renter-online-payments` flag. With the flag
 * off the same form still books — it simply says what will be due on
 * collection — because the flag gates a *surface*, not the schema: the payments
 * ledger already has an `online` method waiting for a processor.
 *
 * The traditional flow's confirmation names the physical documents to bring.
 * Arriving without them is the commonest way a booking fails, and it is
 * entirely preventable with one sentence in the right place.
 */
export function BookingForm({
  slug,
  stationId,
  stationName,
  zones,
  types,
  defaultTypeId,
  from,
  to,
  quoted,
}: {
  slug: string;
  stationId: number;
  stationName: string;
  zones: Zone[];
  types: TypeOption[];
  defaultTypeId?: number;
  from: string;
  to: string;
  quoted: { priceCents: number; depositCents: number } | null;
}) {
  const onlinePayments = useFlag('renterOnlinePayments');
  const [pickup, setPickup] = useState<'station' | 'delivery'>('station');
  const [dropoff, setDropoff] = useState<'station' | 'collection'>('station');
  const [flow, setFlow] = useState<'traditional' | 'online'>('traditional');
  const [fix, setFix] = useState<{ latitude: number; longitude: number } | null>(null);
  const [fixing, setFixing] = useState(false);
  const [fixError, setFixError] = useState<string | null>(null);

  const freeZone = zones.find((zone) => zone.feeCents === 0);
  const needsAddress = pickup === 'delivery' || dropoff === 'collection';
  // Zones defined by a radius cannot be tested against a street name, so for
  // those the fee genuinely needs a position. Zones defined by ward lists do
  // not, and asking for a location there would be collecting it for nothing.
  const needsFix = zones.some((zone) => zone.radiusM !== null);

  function locate() {
    if (!('geolocation' in navigator)) {
      setFixError('This browser will not share a location. Type the address and the station will work it out.');
      return;
    }
    setFixing(true);
    setFixError(null);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setFix({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        });
        setFixing(false);
      },
      () => {
        setFixing(false);
        setFixError(
          'No location shared. You can still book — the station will price the delivery when they confirm it.',
        );
      },
      { timeout: 10_000 },
    );
  }

  return (
    <ActionForm
      action={book}
      onDone={(result) =>
        result.ok ? (
          <div className="mt-4 border border-success-200 bg-success-25 p-4 dark:border-success-900/60 dark:bg-success-500/10">
            <p className="text-theme-sm font-medium text-gray-900 dark:text-white">
              Asked for. Your reference is{' '}
              <span className="font-mono">{result.reference}</span>.
            </p>
            <p className="mt-1.5 text-theme-xs text-gray-700 dark:text-gray-300">
              {flow === 'traditional'
                ? 'Bring your ID card and driving licence when you collect it — the station keeps one of them until you bring the machine back.'
                : 'Upload your ID and licence from your booking page, and you can ride away on collection without leaving anything behind.'}
            </p>
            <p className="mt-1.5 font-mono text-[11px] text-gray-600 tabular dark:text-gray-400">
              <Money cents={result.priceCents} /> for the rental
              {result.deliveryFeeCents > 0 && (
                <>
                  {' + '}
                  <Money cents={result.deliveryFeeCents} /> delivery
                </>
              )}
              {result.depositCents > 0 && (
                <>
                  {' · '}
                  <Money cents={result.depositCents} /> deposit, returned to you
                </>
              )}
            </p>
            <Link
              href={`/r/${result.reference}`}
              className="btn-label mt-3 inline-block border border-gray-300 px-4 py-2.5 hover:bg-white dark:border-gray-700 dark:text-gray-200"
            >
              Open your booking
            </Link>
          </div>
        ) : null
      }
    >
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="stationId" value={stationId} />
      <input type="hidden" name="pickup" value={pickup} />
      <input type="hidden" name="dropoff" value={dropoff} />
      <input type="hidden" name="flow" value={flow} />

      <div className="space-y-6">
        <section className="space-y-3.5">
          <h2 className="label-cap-sm font-medium text-gray-900 dark:text-white">
            What and when
          </h2>
          <Field label="Machine">
            <select
              name="vehicleTypeId"
              required
              defaultValue={defaultTypeId ?? ''}
              className={inputClass}
            >
              <option value="">Choose a machine</option>
              {types.map((type) => (
                <option key={type.id} value={type.id}>
                  {type.name} · {type.available} free
                  {type.licenceRequired
                    ? ` · licence ${type.licenceClass || 'required'}`
                    : ' · no licence'}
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
        </section>

        <section className="space-y-3.5 border-t border-gray-200 pt-5 dark:border-gray-800">
          <h2 className="label-cap-sm font-medium text-gray-900 dark:text-white">
            Getting it, and giving it back
          </h2>

          <fieldset>
            <legend className="label-cap">Collecting it</legend>
            <div className="mt-1.5 space-y-1.5">
              <label className="flex items-start gap-2 text-theme-sm text-gray-800 dark:text-gray-200">
                <input
                  type="radio"
                  checked={pickup === 'station'}
                  onChange={() => setPickup('station')}
                  className="mt-1"
                />
                <span>
                  I&rsquo;ll come to {stationName}
                  <span className="block text-theme-xs text-gray-500 dark:text-gray-400">
                    No fee.
                  </span>
                </span>
              </label>
              <label className="flex items-start gap-2 text-theme-sm text-gray-800 dark:text-gray-200">
                <input
                  type="radio"
                  checked={pickup === 'delivery'}
                  onChange={() => setPickup('delivery')}
                  className="mt-1"
                />
                <span>
                  Bring it to me
                  <span className="block text-theme-xs text-gray-500 dark:text-gray-400">
                    {freeZone
                      ? `Free within ${
                          freeZone.radiusM
                            ? `${(freeZone.radiusM / 1000).toFixed(1)} km`
                            : freeZone.name
                        }, charged beyond it.`
                      : 'Charged by distance from the station.'}
                  </span>
                </span>
              </label>
            </div>
          </fieldset>

          <fieldset>
            <legend className="label-cap">Bringing it back</legend>
            <div className="mt-1.5 space-y-1.5">
              <label className="flex items-center gap-2 text-theme-sm text-gray-800 dark:text-gray-200">
                <input
                  type="radio"
                  checked={dropoff === 'station'}
                  onChange={() => setDropoff('station')}
                />
                <span>I&rsquo;ll drop it at a station</span>
              </label>
              <label className="flex items-center gap-2 text-theme-sm text-gray-800 dark:text-gray-200">
                <input
                  type="radio"
                  checked={dropoff === 'collection'}
                  onChange={() => setDropoff('collection')}
                />
                <span>Come and collect it from me</span>
              </label>
            </div>
          </fieldset>

          {needsAddress && (
            <div className="space-y-3.5 border border-gray-200 p-3.5 dark:border-gray-800">
              <Field
                label="Address"
                hint="The fee depends on which zone this falls in. An address outside every zone cannot be delivered to — collecting from the station still works."
              >
                <input
                  type="text"
                  name="address"
                  required
                  className={inputClass}
                  placeholder="12 Nguyễn Huệ, apartment 4B"
                />
              </Field>
              <div className="grid gap-3.5 sm:grid-cols-3">
                <Field label="Ward">
                  <input type="text" name="ward" className={inputClass} />
                </Field>
                <Field label="District">
                  <input type="text" name="district" className={inputClass} />
                </Field>
                <Field label="City">
                  <input
                    type="text"
                    name="city"
                    defaultValue="Ho Chi Minh City"
                    className={inputClass}
                  />
                </Field>
              </div>
              {needsFix && (
                <div className="border-t border-gray-200 pt-3 dark:border-gray-800">
                  {fix ? (
                    <p className="text-theme-xs text-success-700 dark:text-success-300">
                      Location shared — the station can price this delivery exactly.
                      <span className="ml-2 font-mono text-[11px] text-gray-500 tabular dark:text-gray-400">
                        {fix.latitude.toFixed(4)}, {fix.longitude.toFixed(4)}
                      </span>
                    </p>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={locate}
                        disabled={fixing}
                        className="btn-label border border-gray-300 px-3 py-2 hover:bg-white disabled:text-gray-400 dark:border-gray-700 dark:text-gray-200"
                      >
                        {fixing ? 'Asking…' : 'Use my location'}
                      </button>
                      <p className="mt-1.5 max-w-prose text-theme-xs text-gray-600 dark:text-gray-400">
                        This operator&rsquo;s delivery zones are measured as a distance
                        from the station, so a position is what decides your fee.
                        Optional — without it the station prices the delivery by hand
                        when they confirm.
                      </p>
                    </>
                  )}
                  {fixError && (
                    <p className="mt-1.5 text-theme-xs text-orange-600 dark:text-orange-300">
                      {fixError}
                    </p>
                  )}
                </div>
              )}

              {fix && (
                <>
                  <input type="hidden" name="latitude" value={fix.latitude} />
                  <input type="hidden" name="longitude" value={fix.longitude} />
                </>
              )}

              {zones.length > 0 && (
                <ul className="space-y-1">
                  {zones.map((zone) => (
                    <li
                      key={zone.id}
                      className="flex items-baseline justify-between font-mono text-[11px] text-gray-600 tabular dark:text-gray-400"
                    >
                      <span>
                        {zone.name}
                        {zone.radiusM !== null &&
                          ` · within ${(zone.radiusM / 1000).toFixed(1)} km`}
                      </span>
                      <span>
                        {zone.feeCents === 0 ? (
                          <span className="text-success-600 dark:text-success-300">free</span>
                        ) : (
                          <Money cents={zone.feeCents} />
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </section>

        <section className="space-y-3.5 border-t border-gray-200 pt-5 dark:border-gray-800">
          <h2 className="label-cap-sm font-medium text-gray-900 dark:text-white">
            How you&rsquo;d like to do this
          </h2>

          <div className="space-y-2.5">
            <label
              className={`flex items-start gap-2.5 border p-3.5 ${
                flow === 'traditional'
                  ? 'border-brand-500 bg-brand-25 dark:border-brand-500 dark:bg-brand-500/10'
                  : 'border-gray-200 dark:border-gray-800'
              }`}
            >
              <input
                type="radio"
                checked={flow === 'traditional'}
                onChange={() => setFlow('traditional')}
                className="mt-1"
              />
              <span>
                <span className="text-theme-sm font-medium text-gray-900 dark:text-white">
                  Pay when I collect it
                </span>
                <span className="mt-1 block text-theme-xs text-gray-600 dark:text-gray-400">
                  Bring your <strong>ID card and driving licence</strong> with you.
                  The station holds one of them while you have the machine and
                  gives it back when you return it. Nothing is charged now.
                </span>
              </span>
            </label>

            {onlinePayments ? (
              <label
                className={`flex items-start gap-2.5 border p-3.5 ${
                  flow === 'online'
                    ? 'border-brand-500 bg-brand-25 dark:border-brand-500 dark:bg-brand-500/10'
                    : 'border-gray-200 dark:border-gray-800'
                }`}
              >
                <input
                  type="radio"
                  checked={flow === 'online'}
                  onChange={() => setFlow('online')}
                  className="mt-1"
                />
                <span>
                  <span className="text-theme-sm font-medium text-gray-900 dark:text-white">
                    Pay now and verify online
                  </span>
                  <span className="mt-1 block text-theme-xs text-gray-600 dark:text-gray-400">
                    Upload your ID and licence after booking. Nothing physical is
                    held, and you collect the machine and ride away.
                  </span>
                </span>
              </label>
            ) : (
              <p className="border border-dashed border-gray-300 p-3.5 text-theme-xs text-gray-600 dark:border-gray-700 dark:text-gray-400">
                Paying online is not switched on for this operator yet, so every
                booking is settled at the counter. Nothing about your booking
                changes when it is — the station will simply be able to take the
                money in advance.
              </p>
            )}
          </div>
        </section>

        <section className="space-y-3.5 border-t border-gray-200 pt-5 dark:border-gray-800">
          <h2 className="label-cap-sm font-medium text-gray-900 dark:text-white">You</h2>
          <div className="grid gap-3.5 sm:grid-cols-2">
            <Field label="Name">
              <input type="text" name="name" required className={inputClass} />
            </Field>
            <Field
              label="Phone"
              hint="How the station reaches you, and how you find this booking again."
            >
              <input type="tel" name="phone" required className={inputClass} />
            </Field>
            <Field label="Email" hint="Optional.">
              <input type="email" name="email" className={inputClass} />
            </Field>
            <Field label="Anything they should know" hint="Optional.">
              <input
                type="text"
                name="note"
                className={inputClass}
                placeholder="Arriving on the 14:20 flight"
              />
            </Field>
          </div>
        </section>

        {quoted && (
          <section className="border-t border-gray-200 pt-5 dark:border-gray-800">
            <div className="flex flex-wrap items-baseline justify-between gap-4">
              <div>
                <div className="label-cap">For these dates</div>
                <div className="mt-1 text-title-sm font-bold tabular text-gray-900 dark:text-white">
                  <Money cents={quoted.priceCents} />
                </div>
              </div>
              <div className="text-right">
                <div className="label-cap">Deposit, returned to you</div>
                <div className="mt-1 font-mono text-theme-sm tabular text-gray-900 dark:text-white">
                  <Money cents={quoted.depositCents} />
                </div>
              </div>
            </div>
            <p className="mt-2 text-theme-xs text-gray-500 dark:text-gray-400">
              The exact figure is confirmed when the station accepts the booking,
              and any delivery fee is added then — it depends on your address.
            </p>
          </section>
        )}

        <Submit busy="Booking…" className="w-full">
          Request this booking
        </Submit>

        <p className="text-theme-xs text-gray-500 dark:text-gray-400">
          This asks the station for the machine; it does not hold it yet. They
          confirm it and you get a reference to quote.
        </p>
      </div>
    </ActionForm>
  );
}

export default BookingForm;
