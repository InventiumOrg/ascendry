'use client';

import { useTranslations } from 'next-intl';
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
  const t = useTranslations('booking');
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
      setFixError(t('locationUnsupported'));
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
        setFixError(t('locationRefused'));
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
              {t.rich('askedFor', {
                reference: result.reference,
                code: (chunks) => <span className="font-mono">{chunks}</span>,
              })}
            </p>
            <p className="mt-1.5 text-theme-xs text-gray-700 dark:text-gray-300">
              {flow === 'traditional'
                ? t('askedForTraditional')
                : t('askedForOnline')}
            </p>
            <p className="mt-1.5 font-mono text-[11px] text-gray-600 tabular dark:text-gray-400">
              <Money cents={result.priceCents} /> {t('forTheRental')}
              {result.deliveryFeeCents > 0 && (
                <>
                  {' + '}
                  <Money cents={result.deliveryFeeCents} /> {t('deliveryFee')}
                </>
              )}
              {result.depositCents > 0 && (
                <>
                  {' · '}
                  <Money cents={result.depositCents} /> {t('depositBack')}
                </>
              )}
            </p>
            <Link
              href={`/r/${result.reference}`}
              className="btn-label mt-3 inline-block border border-gray-300 px-4 py-2.5 hover:bg-white dark:border-gray-700 dark:text-gray-200"
            >
              {t('openYourBooking')}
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
            {t('whatAndWhen')}
          </h2>
          <Field label={t('machine')}>
            <select
              name="vehicleTypeId"
              required
              defaultValue={defaultTypeId ?? ''}
              className={inputClass}
            >
              <option value="">{t('chooseMachine')}</option>
              {types.map((type) => (
                <option key={type.id} value={type.id}>
                  {t('optionFree', { name: type.name, count: type.available })}
                  {type.licenceRequired
                    ? type.licenceClass
                      ? t('optionLicenceClass', { class: type.licenceClass })
                      : t('optionLicence')
                    : t('optionNoLicence')}
                </option>
              ))}
            </select>
          </Field>
          <div className="grid gap-3.5 sm:grid-cols-2">
            <Field label={t('from')}>
              <input
                type="datetime-local"
                name="startAt"
                required
                defaultValue={from}
                className={inputClass}
              />
            </Field>
            <Field label={t('backBy')}>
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
            {t('gettingAndGiving')}
          </h2>

          <fieldset>
            <legend className="label-cap">{t('collectingIt')}</legend>
            <div className="mt-1.5 space-y-1.5">
              <label className="flex items-start gap-2 text-theme-sm text-gray-800 dark:text-gray-200">
                <input
                  type="radio"
                  checked={pickup === 'station'}
                  onChange={() => setPickup('station')}
                  className="mt-1"
                />
                <span>
                  {t('comeToStation', { station: stationName })}
                  <span className="block text-theme-xs text-gray-500 dark:text-gray-400">
                    {t('noFee')}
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
                  {t('bringItToMe')}
                  <span className="block text-theme-xs text-gray-500 dark:text-gray-400">
                    {freeZone
                      ? t('freeWithin', {
                          where: freeZone.radiusM
                            ? `${(freeZone.radiusM / 1000).toFixed(1)} km`
                            : freeZone.name,
                        })
                      : t('chargedByDistance')}
                  </span>
                </span>
              </label>
            </div>
          </fieldset>

          <fieldset>
            <legend className="label-cap">{t('bringingItBack')}</legend>
            <div className="mt-1.5 space-y-1.5">
              <label className="flex items-center gap-2 text-theme-sm text-gray-800 dark:text-gray-200">
                <input
                  type="radio"
                  checked={dropoff === 'station'}
                  onChange={() => setDropoff('station')}
                />
                <span>{t('dropAtStation')}</span>
              </label>
              <label className="flex items-center gap-2 text-theme-sm text-gray-800 dark:text-gray-200">
                <input
                  type="radio"
                  checked={dropoff === 'collection'}
                  onChange={() => setDropoff('collection')}
                />
                <span>{t('collectFromMe')}</span>
              </label>
            </div>
          </fieldset>

          {needsAddress && (
            <div className="space-y-3.5 border border-gray-200 p-3.5 dark:border-gray-800">
              <Field label={t('address')} hint={t('addressHint')}>
                <input
                  type="text"
                  name="address"
                  required
                  className={inputClass}
                  placeholder={t('addressPlaceholder')}
                />
              </Field>
              <div className="grid gap-3.5 sm:grid-cols-3">
                <Field label={t('ward')}>
                  <input type="text" name="ward" className={inputClass} />
                </Field>
                <Field label={t('district')}>
                  <input type="text" name="district" className={inputClass} />
                </Field>
                <Field label={t('city')}>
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
                      {t('locationShared')}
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
                        {fixing ? t('locating') : t('useMyLocation')}
                      </button>
                      <p className="mt-1.5 max-w-prose text-theme-xs text-gray-600 dark:text-gray-400">
                        {t('locationWhy')}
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
                          t('zoneWithin', { km: (zone.radiusM / 1000).toFixed(1) })}
                      </span>
                      <span>
                        {zone.feeCents === 0 ? (
                          <span className="text-success-600 dark:text-success-300">
                            {t('zoneFree')}
                          </span>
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
            {t('howYoudLike')}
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
                  {t('payOnCollection')}
                </span>
                <span className="mt-1 block text-theme-xs text-gray-600 dark:text-gray-400">
                  {t.rich('payOnCollectionNote', {
                    strong: (chunks) => <strong>{chunks}</strong>,
                  })}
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
                    {t('payOnline')}
                  </span>
                  <span className="mt-1 block text-theme-xs text-gray-600 dark:text-gray-400">
                    {t('payOnlineNote')}
                  </span>
                </span>
              </label>
            ) : (
              <p className="border border-dashed border-gray-300 p-3.5 text-theme-xs text-gray-600 dark:border-gray-700 dark:text-gray-400">
                {t('payOnlineOff')}
              </p>
            )}
          </div>
        </section>

        <section className="space-y-3.5 border-t border-gray-200 pt-5 dark:border-gray-800">
          <h2 className="label-cap-sm font-medium text-gray-900 dark:text-white">
            {t('you')}
          </h2>
          <div className="grid gap-3.5 sm:grid-cols-2">
            <Field label={t('name')}>
              <input type="text" name="name" required className={inputClass} />
            </Field>
            <Field label={t('phone')} hint={t('phoneHint')}>
              <input type="tel" name="phone" required className={inputClass} />
            </Field>
            <Field label={t('email')} hint={t('optional')}>
              <input type="email" name="email" className={inputClass} />
            </Field>
            <Field label={t('note')} hint={t('optional')}>
              <input
                type="text"
                name="note"
                className={inputClass}
                placeholder={t('notePlaceholder')}
              />
            </Field>
          </div>
        </section>

        {quoted && (
          <section className="border-t border-gray-200 pt-5 dark:border-gray-800">
            <div className="flex flex-wrap items-baseline justify-between gap-4">
              <div>
                <div className="label-cap">{t('forTheseDates')}</div>
                <div className="mt-1 text-title-sm font-bold tabular text-gray-900 dark:text-white">
                  <Money cents={quoted.priceCents} />
                </div>
              </div>
              <div className="text-right">
                <div className="label-cap">{t('depositReturned')}</div>
                <div className="mt-1 font-mono text-theme-sm tabular text-gray-900 dark:text-white">
                  <Money cents={quoted.depositCents} />
                </div>
              </div>
            </div>
            <p className="mt-2 text-theme-xs text-gray-500 dark:text-gray-400">
              {t('quoteNote')}
            </p>
          </section>
        )}

        <Submit busy={t('submitBusy')} className="w-full">
          {t('submit')}
        </Submit>

        <p className="text-theme-xs text-gray-500 dark:text-gray-400">
          {t('submitNote')}
        </p>
      </div>
    </ActionForm>
  );
}

export default BookingForm;
