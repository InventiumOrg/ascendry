'use client';

import { useState } from 'react';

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

  if (rental.status === 'requested') {
    return (
      <div className="space-y-5">
        <ActionForm action={confirmRental}>
          <input type="hidden" name="rentalId" value={rental.id} />
          <div className="space-y-3.5">
            <Field
              label="Machine"
              hint={
                free.length === 0
                  ? 'Nothing of this type is free for these dates. Confirming will be refused.'
                  : 'Longest idle first. Leave on “whichever is free” to let the system pick.'
              }
            >
              <select name="vehicleId" className={inputClass} defaultValue="">
                <option value="">Whichever is free ({free.length} available)</option>
                {free.map((vehicle) => (
                  <option key={vehicle.id} value={vehicle.id}>
                    {vehicle.plate ?? `#${vehicle.id}`}
                    {vehicle.lastMovedAt
                      ? ` · last moved ${vehicle.lastMovedAt.toISOString().slice(0, 10)}`
                      : ' · never moved'}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Note" hint="Goes on the event ledger, not to the customer.">
              <input type="text" name="note" className={inputClass} />
            </Field>
            <Submit busy="Confirming…">Confirm and assign</Submit>
          </div>
        </ActionForm>

        <div className="border-t border-gray-200 pt-4 dark:border-gray-800">
          {showDecline ? (
            <ActionForm action={declineRental}>
              <input type="hidden" name="rentalId" value={rental.id} />
              <Field
                label="Why it is being declined"
                hint="Required. The customer is told this, so write it for them."
              >
                <input
                  type="text"
                  name="reason"
                  required
                  className={inputClass}
                  placeholder="No 110 cc machine free on those dates"
                />
              </Field>
              <div className="mt-3 flex gap-2">
                <Submit tone="danger" busy="Declining…">
                  Decline
                </Submit>
                <button
                  type="button"
                  onClick={() => setShowDecline(false)}
                  className="label-cap-sm px-3 py-2.5 text-gray-600 hover:underline dark:text-gray-400"
                >
                  Keep it
                </button>
              </div>
            </ActionForm>
          ) : (
            <button
              type="button"
              onClick={() => setShowDecline(true)}
              className="label-cap-sm border border-error-300 px-4 py-2.5 font-medium text-error-700 hover:bg-error-50 dark:border-error-800 dark:text-error-300 dark:hover:bg-error-500/10"
            >
              Decline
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
              {rental.plate ?? `machine #${rental.vehicleId}`} is held for this rental.
              Record its condition as it leaves, so a dispute later has a reading to
              argue with.
            </p>

            <div className="grid gap-3.5 sm:grid-cols-3">
              <Field label="Distance (km)">
                <input type="number" name="odometerKm" min={0} className={inputClass} />
              </Field>
              {electric ? (
                <Field label="Charge (%)">
                  <input
                    type="number"
                    name="chargePct"
                    min={0}
                    max={100}
                    className={inputClass}
                  />
                </Field>
              ) : (
                <Field label="Fuel (%)">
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
                <legend className="label-cap">Physical documents taken</legend>
                <p className="mt-1 mb-2 text-theme-xs text-gray-600 dark:text-gray-400">
                  Each one ticked is logged into your custody and has to be handed
                  back. An unreturned ID shows on the dashboard until it is.
                </p>
                <div className="space-y-1.5">
                  {(
                    [
                      ['national_id', 'National ID card'],
                      ['driver_licence', 'Driver licence'],
                      ['passport', 'Passport'],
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
                Pre-paid online flow: documents were verified from uploads, so no
                physical ID is taken. Do not keep paper against this rental.
              </p>
            )}

            <Field label="Note">
              <input
                type="text"
                name="note"
                className={inputClass}
                placeholder="Scratch on the left panel, shown to the customer"
              />
            </Field>

            <Submit busy="Handing out…">Hand out</Submit>
          </div>
        </ActionForm>

        <div className="border-t border-gray-200 pt-4 dark:border-gray-800">
          <ActionForm action={cancelRental}>
            <input type="hidden" name="rentalId" value={rental.id} />
            <Field label="If they did not turn up">
              <input
                type="text"
                name="reason"
                className={inputClass}
                placeholder="No contact, two hours past the start"
              />
            </Field>
            <label className="mt-2 flex items-center gap-2 text-theme-sm text-gray-700 dark:text-gray-300">
              <input type="checkbox" name="noShow" defaultChecked />
              <span>Record it as a no-show rather than a cancellation</span>
            </label>
            <div className="mt-3">
              <Submit tone="danger" busy="Recording…">
                Release the machine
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
              <Field label="Distance (km)">
                <input type="number" name="odometerKm" min={0} className={inputClass} />
              </Field>
              {electric ? (
                <Field label="Charge (%)">
                  <input
                    type="number"
                    name="chargePct"
                    min={0}
                    max={100}
                    className={inputClass}
                  />
                </Field>
              ) : (
                <Field label="Fuel (%)">
                  <input
                    type="number"
                    name="fuelPct"
                    min={0}
                    max={100}
                    className={inputClass}
                  />
                </Field>
              )}
              <Field label="Returned to" hint="Where it physically is now.">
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
                It came back damaged
                <span className="block text-theme-xs text-gray-500 dark:text-gray-400">
                  Opens a workshop job and holds it off the road instead of
                  returning it to availability.
                </span>
              </span>
            </label>

            {rental.heldDocuments > 0 && (
              <fieldset className="border border-orange-200 px-3 py-2.5 dark:border-orange-900/60">
                <legend className="label-cap !text-orange-600 dark:!text-orange-300">
                  {rental.heldDocuments} document
                  {rental.heldDocuments === 1 ? '' : 's'} in your custody
                </legend>
                <label className="mt-1.5 flex items-start gap-2 text-theme-sm text-gray-800 dark:text-gray-200">
                  <input
                    type="radio"
                    name="releaseCollateral"
                    value="yes"
                    defaultChecked
                    className="mt-1"
                  />
                  <span>Handed back to the customer now</span>
                </label>
                <label className="mt-1 flex items-start gap-2 text-theme-sm text-gray-800 dark:text-gray-200">
                  <input type="radio" name="releaseCollateral" value="no" className="mt-1" />
                  <span>
                    Still held
                    <span className="block text-theme-xs text-gray-500 dark:text-gray-400">
                      It stays on the dashboard as an open custody until released.
                    </span>
                  </span>
                </label>
              </fieldset>
            )}

            <Field label="Note">
              <input type="text" name="note" className={inputClass} />
            </Field>

            <Submit busy="Closing…">Take it back</Submit>
          </div>
        </ActionForm>

        <div className="border-t border-gray-200 pt-4 dark:border-gray-800">
          <ActionForm action={extendRental}>
            <input type="hidden" name="rentalId" value={rental.id} />
            <Field
              label="Extend to"
              hint="Repriced as one longer rental, not as a second one — so a week-long extension gets the weekly rate."
            >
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
              <Submit tone="quiet" busy="Extending…">
                Extend
              </Submit>
            </div>
          </ActionForm>
        </div>
      </div>
    );
  }

  return (
    <p className="text-theme-sm text-gray-600 dark:text-gray-400">
      Nothing left to do: this rental is {rental.status.replace('_', '-')}. Its
      events below are the record of what happened.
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

  return (
    <ActionForm action={takePayment}>
      <input type="hidden" name="rentalId" value={rental.id} />
      <div className="grid gap-3.5 sm:grid-cols-2">
        <Field label="What for">
          <select
            name="kind"
            className={inputClass}
            defaultValue={owedCents > 0 ? 'balance' : 'deposit'}
          >
            <option value="balance">Balance</option>
            <option value="deposit">Deposit</option>
            <option value="late_fee">Late fee</option>
            <option value="refund">Refund (deposit back)</option>
          </select>
        </Field>
        <Field label="Amount (USD)" hint="Stored as whole cents, whatever the display currency.">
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
        <Field label="How">
          <select name="method" className={inputClass} defaultValue="cash">
            <option value="cash">Cash</option>
            <option value="card">Card</option>
            <option value="transfer">Transfer</option>
            <option value="online">Online</option>
          </select>
        </Field>
        <Field label="Reference" hint="Transfer note or receipt number, if there is one.">
          <input type="text" name="reference" className={inputClass} />
        </Field>
      </div>
      <div className="mt-4">
        <Submit busy="Recording…">Record payment</Submit>
      </div>
      <p className="mt-2 text-theme-xs text-gray-500 dark:text-gray-400">
        Recording is not charging. Ascendry keeps the ledger; no card is taken here.
      </p>
    </ActionForm>
  );
}
