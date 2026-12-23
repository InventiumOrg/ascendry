'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';

import { ActionForm, Field, Submit, inputClass } from '@/components/common/ActionForm';
import {
  cancelRental,
  confirmRental,
  declineRental,
  extendRental,
  handOutRental,
  returnRentalAction,
  takePayment,
} from '@/app/actions/rentals';
import type { Rental } from '@/server/rentals';

type FreeVehicle = { id: number; plate: string | null; lastMovedAt: Date | null };
type StationOption = { id: number; name: string };

/**
 * The counter, as the few things a rental can actually have done to it next.
 *
 * Only the moves that are legal from the current status are rendered. A greyed
 * "hand out" button on a rental that has not been confirmed teaches staff that
 * buttons lie; not drawing it teaches them that the screen knows the order of
 * things. The domain refuses the illegal move regardless — this is the second
 * line, not the only one.
 */
export function CounterActions({
  rental,
  free,
  stations,
  electric,
}: {
  rental: Rental;
  /** Machines genuinely free for this rental's window, longest-idle first. */
  free: FreeVehicle[];
  stations: StationOption[];
  electric: boolean;
}) {
  const [showDecline, setShowDecline] = useState(false);
  const t = useTranslations('admin.rentals.counter');
  const tStatus = useTranslations('admin.status.rental');

  if (rental.status === 'requested') {
    return (
      <div className="space-y-5">
        <ActionForm action={confirmRental}>
          <input type="hidden" name="rentalId" value={rental.id} />
          <div className="space-y-3.5">
            <Field
              label={t('machineLabel')}
              hint={free.length === 0 ? t('machineHintEmpty') : t('machineHint')}
            >
              <select name="vehicleId" className={inputClass} defaultValue="">
                <option value="">{t('whicheverFree', { count: free.length })}</option>
                {free.map((vehicle) => (
                  <option key={vehicle.id} value={vehicle.id}>
                    {vehicle.plate ?? `#${vehicle.id}`}
                    {vehicle.lastMovedAt
                      ? t('lastMoved', { date: vehicle.lastMovedAt.toISOString().slice(0, 10) })
                      : t('neverMoved')}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t('noteLabel')} hint={t('noteHintEvent')}>
              <input type="text" name="note" className={inputClass} />
            </Field>
            <Submit busy={t('confirming')}>{t('confirmAndAssign')}</Submit>
          </div>
        </ActionForm>

        <div className="border-t border-gray-200 pt-4 dark:border-gray-800">
          {showDecline ? (
            <ActionForm action={declineRental}>
              <input type="hidden" name="rentalId" value={rental.id} />
              <Field label={t('declineReasonLabel')} hint={t('declineReasonHint')}>
                <input
                  type="text"
                  name="reason"
                  required
                  className={inputClass}
                  placeholder={t('declineReasonPlaceholder')}
                />
              </Field>
              <div className="mt-3 flex gap-2">
                <Submit tone="danger" busy={t('declining')}>
                  {t('decline')}
                </Submit>
                <button
                  type="button"
                  onClick={() => setShowDecline(false)}
                  className="label-cap-sm px-3 py-2.5 text-gray-600 hover:underline dark:text-gray-400"
                >
                  {t('keepIt')}
                </button>
              </div>
            </ActionForm>
          ) : (
            <button
              type="button"
              onClick={() => setShowDecline(true)}
              className="label-cap-sm border border-error-300 px-4 py-2.5 font-medium text-error-700 hover:bg-error-50 dark:border-error-800 dark:text-error-300 dark:hover:bg-error-500/10"
            >
              {t('decline')}
            </button>
          )}
        </div>
      </div>
    );
  }

  if (rental.status === 'confirmed') {
    return (
      <div className="space-y-5">
        <ActionForm action={handOutRental}>
          <input type="hidden" name="rentalId" value={rental.id} />
          <div className="space-y-3.5">
            <p className="text-theme-sm text-gray-700 dark:text-gray-300">
              {t('heldForRental', {
                name: rental.plate ?? `#${rental.vehicleId}`,
              })}
            </p>

            <div className="grid gap-3.5 sm:grid-cols-3">
              <Field label={t('distanceLabel')}>
                <input type="number" name="odometerKm" min={0} className={inputClass} />
              </Field>
              {electric ? (
                <Field label={t('chargeLabel')}>
                  <input
                    type="number"
                    name="chargePct"
                    min={0}
                    max={100}
                    className={inputClass}
                  />
                </Field>
              ) : (
                <Field label={t('fuelLabel')}>
                  <input
                    type="number"
                    name="fuelPct"
                    min={0}
                    max={100}
                    className={inputClass}
                  />
                </Field>
              )}
            </div>

            {rental.flow === 'traditional' ? (
              <fieldset>
                <legend className="label-cap">{t('physicalDocsTaken')}</legend>
                <p className="mt-1 mb-2 text-theme-xs text-gray-600 dark:text-gray-400">
                  {t('physicalDocsNote')}
                </p>
                <div className="space-y-1.5">
                  {(
                    [
                      ['national_id', t('nationalId')],
                      ['driver_licence', t('driverLicence')],
                      ['passport', t('passport')],
                    ] as const
                  ).map(([value, label]) => (
                    <label
                      key={value}
                      className="flex items-center gap-2 text-theme-sm text-gray-800 dark:text-gray-200"
                    >
                      <input type="checkbox" name="collateral" value={value} />
                      <span>{label}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
            ) : (
              <p className="border border-gray-200 px-3 py-2.5 text-theme-xs text-gray-600 dark:border-gray-800 dark:text-gray-400">
                {t('prepaidNote')}
              </p>
            )}

            <Field label={t('noteLabel')}>
              <input
                type="text"
                name="note"
                className={inputClass}
                placeholder={t('notePlaceholderHandout')}
              />
            </Field>

            <Submit busy={t('handingOut')}>{t('handOut')}</Submit>
          </div>
        </ActionForm>

        <div className="border-t border-gray-200 pt-4 dark:border-gray-800">
          <ActionForm action={cancelRental}>
            <input type="hidden" name="rentalId" value={rental.id} />
            <Field label={t('noShowLabel')}>
              <input
                type="text"
                name="reason"
                className={inputClass}
                placeholder={t('noShowPlaceholder')}
              />
            </Field>
            <label className="mt-2 flex items-center gap-2 text-theme-sm text-gray-700 dark:text-gray-300">
              <input type="checkbox" name="noShow" defaultChecked />
              <span>{t('recordAsNoShow')}</span>
            </label>
            <div className="mt-3">
              <Submit tone="danger" busy={t('recording')}>
                {t('releaseMachine')}
              </Submit>
            </div>
          </ActionForm>
        </div>
      </div>
    );
  }

  if (rental.status === 'out') {
    return (
      <div className="space-y-5">
        <ActionForm action={returnRentalAction}>
          <input type="hidden" name="rentalId" value={rental.id} />
          <div className="space-y-3.5">
            <div className="grid gap-3.5 sm:grid-cols-3">
              <Field label={t('distanceLabel')}>
                <input type="number" name="odometerKm" min={0} className={inputClass} />
              </Field>
              {electric ? (
                <Field label={t('chargeLabel')}>
                  <input
                    type="number"
                    name="chargePct"
                    min={0}
                    max={100}
                    className={inputClass}
                  />
                </Field>
              ) : (
                <Field label={t('fuelLabel')}>
                  <input
                    type="number"
                    name="fuelPct"
                    min={0}
                    max={100}
                    className={inputClass}
                  />
                </Field>
              )}
              <Field label={t('returnedToLabel')} hint={t('returnedToHint')}>
                <select
                  name="stationId"
                  className={inputClass}
                  defaultValue={rental.stationId}
                >
                  {stations.map((station) => (
                    <option key={station.id} value={station.id}>
                      {station.name}
                    </option>
                  ))}
                </select>
              </Field>
            </div>

            <label className="flex items-start gap-2 text-theme-sm text-gray-800 dark:text-gray-200">
              <input type="checkbox" name="damaged" className="mt-1" />
              <span>
                {t('cameBackDamaged')}
                <span className="block text-theme-xs text-gray-500 dark:text-gray-400">
                  {t('damagedHint')}
                </span>
              </span>
            </label>

            {rental.heldDocuments > 0 && (
              <fieldset className="border border-orange-200 px-3 py-2.5 dark:border-orange-900/60">
                <legend className="label-cap !text-orange-600 dark:!text-orange-300">
                  {t('docsInCustody', { count: rental.heldDocuments })}
                </legend>
                <label className="mt-1.5 flex items-start gap-2 text-theme-sm text-gray-800 dark:text-gray-200">
                  <input
                    type="radio"
                    name="releaseCollateral"
                    value="yes"
                    defaultChecked
                    className="mt-1"
                  />
                  <span>{t('handedBackNow')}</span>
                </label>
                <label className="mt-1 flex items-start gap-2 text-theme-sm text-gray-800 dark:text-gray-200">
                  <input type="radio" name="releaseCollateral" value="no" className="mt-1" />
                  <span>
                    {t('stillHeldLabel')}
                    <span className="block text-theme-xs text-gray-500 dark:text-gray-400">
                      {t('stillHeldHint')}
                    </span>
                  </span>
                </label>
              </fieldset>
            )}

            <Field label={t('noteLabel')}>
              <input type="text" name="note" className={inputClass} />
            </Field>

            <Submit busy={t('closing')}>{t('takeItBack')}</Submit>
          </div>
        </ActionForm>

        <div className="border-t border-gray-200 pt-4 dark:border-gray-800">
          <ActionForm action={extendRental}>
            <input type="hidden" name="rentalId" value={rental.id} />
            <Field label={t('extendToLabel')} hint={t('extendToHint')}>
              <input
                type="datetime-local"
                name="dueAt"
                required
                className={inputClass}
                defaultValue={new Date(rental.dueAt.getTime() + 86_400_000)
                  .toISOString()
                  .slice(0, 16)}
              />
            </Field>
            <div className="mt-3">
              <Submit tone="quiet" busy={t('extending')}>
                {t('extend')}
              </Submit>
            </div>
          </ActionForm>
        </div>
      </div>
    );
  }

  return (
    <p className="text-theme-sm text-gray-600 dark:text-gray-400">
      {t('nothingLeftToDo', { status: tStatus(rental.status) })}
    </p>
  );
}

/**
 * Taking money, in dollars, against a rental.
 *
 * Deliberately separate from the counter flow: money arrives at times that have
 * nothing to do with the rental's status — a deposit before it leaves, the
 * balance on return, a refund a week later — and bundling it into hand-out would
 * mean a second payment had nowhere to go.
 */
export function PaymentForm({
  rental,
  owedCents,
  depositCents,
}: {
  rental: Rental;
  owedCents: number;
  depositCents: number;
}) {
  const suggestion = owedCents > 0 ? owedCents : depositCents;
  const t = useTranslations('admin.rentals.counter');

  return (
    <ActionForm action={takePayment}>
      <input type="hidden" name="rentalId" value={rental.id} />
      <div className="grid gap-3.5 sm:grid-cols-2">
        <Field label={t('paymentWhatFor')}>
          <select
            name="kind"
            className={inputClass}
            defaultValue={owedCents > 0 ? 'balance' : 'deposit'}
          >
            <option value="balance">{t('balance')}</option>
            <option value="deposit">{t('deposit')}</option>
            <option value="late_fee">{t('lateFee')}</option>
            <option value="refund">{t('refund')}</option>
          </select>
        </Field>
        <Field label={t('amountLabel')} hint={t('amountHint')}>
          <input
            type="number"
            name="amountUsd"
            min={0}
            step="0.01"
            required
            defaultValue={(suggestion / 100).toFixed(2)}
            className={inputClass}
          />
        </Field>
        <Field label={t('howLabel')}>
          <select name="method" className={inputClass} defaultValue="cash">
            <option value="cash">{t('cash')}</option>
            <option value="card">{t('card')}</option>
            <option value="transfer">{t('transfer')}</option>
            <option value="online">{t('online')}</option>
          </select>
        </Field>
        <Field label={t('referenceLabel')} hint={t('referenceHint')}>
          <input type="text" name="reference" className={inputClass} />
        </Field>
      </div>
      <div className="mt-4">
        <Submit busy={t('recording')}>{t('recordPayment')}</Submit>
      </div>
      <p className="mt-2 text-theme-xs text-gray-500 dark:text-gray-400">
        {t('recordingNotCharging')}
      </p>
    </ActionForm>
  );
}
