import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';

import { Money } from '@/components/common/Money';
import { Empty, Panel, Readout } from '@/components/common/Panel';
import {
  DocumentStatusChip,
  FlowChip,
  RentalStatusChip,
} from '@/components/common/StatusChip';
import { When, describeGap } from '@/components/common/When';
import { requireScreenPrincipal } from '@/lib/data-server';
import { canOperateCounter, canViewDocuments } from '@/lib/roles';
import { freeVehicles } from '@/server/availability';
import { licenceStanding } from '@/server/customers';
import { listDocuments } from '@/server/documents';
import { lateFee, planFor } from '@/server/pricing';
import {
  balanceOf,
  custodyOf,
  eventsOf,
  getRental,
  paymentsOf,
} from '@/server/rentals';
import { listStations } from '@/server/stations';
import { listVehicleTypes } from '@/server/vehicles';

import { CounterActions, PaymentForm } from './CounterActions';

export const metadata: Metadata = { title: 'Rental · Ascendry' };

const EVENT_WORD: Record<string, string> = {
  requested: 'Requested',
  confirmed: 'Confirmed, machine assigned',
  declined: 'Declined',
  assigned: 'Machine reassigned',
  handed_out: 'Handed out',
  extended: 'Extended',
  returned: 'Returned',
  cancelled: 'Cancelled',
  no_show: 'Recorded as a no-show',
  damaged: 'Came back damaged',
};

const STANDING_WORD: Record<string, string> = {
  ok: 'Licence verified and in date',
  expired: 'Licence has expired',
  'wrong-class': 'Licence is for the wrong class of machine',
  pending: 'Licence uploaded, not yet verified',
  unknown: 'No licence on file — paper is checked at the counter',
};

/**
 * One rental, with the counter's work on the right and the record on the left.
 *
 * The event ledger is shown in full rather than summarised into a status,
 * because the status is derived from it and a disagreement between the two is
 * exactly the bug worth being able to see. Money is shown as three separate
 * figures — priced, taken, deposit held — and never netted into one, since a
 * deposit is the customer's money and adding it to takings tells an owner they
 * have been paid when they are holding a bond.
 */
export default async function RentalPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const principal = await requireScreenPrincipal();
  const { id } = await params;
  const rentalId = Number(id);
  if (!Number.isFinite(rentalId)) notFound();

  const rental = await getRental(principal, rentalId);
  if (!rental) notFound();

  const now = new Date();
  const [events, paid, custody, stations, types, standing, documents, plan] =
    await Promise.all([
      eventsOf(principal, rentalId),
      paymentsOf(principal, rentalId),
      custodyOf(principal, rentalId),
      listStations(principal),
      listVehicleTypes(principal),
      licenceStanding(principal, rental.customerId),
      canViewDocuments(principal)
        ? listDocuments(principal, { customerId: rental.customerId })
        : Promise.resolve([]),
      // The plan in force *when the rental started*, not today's: a rate change
      // must not re-price a late fee on a rental somebody booked last week.
      planFor(
        principal.tenantId,
        rental.vehicleTypeId,
        rental.stationId,
        rental.startAt,
      ),
    ]);

  const type = types.find((t) => t.id === rental.vehicleTypeId);
  const electric = rental.power === 'electric';
  const money = balanceOf(rental);
  const counter = canOperateCounter(principal);

  // Only fetched when it can be acted on: a confirmed rental already holds a
  // machine, and asking what else is free would be a question with no use.
  const free =
    rental.status === 'requested'
      ? await freeVehicles(
          principal,
          { startAt: rental.startAt, dueAt: rental.dueAt },
          { stationId: rental.stationId, vehicleTypeId: rental.vehicleTypeId },
        )
      : [];

  // What the fee *would* be if it came back now. Not a charge: the real one is
  // computed at return, from the plan in force when the rental started.
  const projected =
    rental.status === 'out' && plan
      ? lateFee(rental.dueAt, now, plan)
      : null;

  const gap = describeGap(now, rental.returnedAt ?? rental.dueAt);
  const openCustody = custody.filter((row) => row.returnedAt === null);

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <nav className="label-cap">
            <Link href="/rentals" className="hover:underline">
              Rentals
            </Link>
          </nav>
          <h1 className="mt-1 flex flex-wrap items-center gap-3 font-mono text-title-sm font-semibold text-gray-900 dark:text-gray-100">
            {rental.reference}
            <RentalStatusChip status={rental.status} />
            <FlowChip flow={rental.flow} />
          </h1>
          <p className="mt-1.5 text-sm text-gray-600 dark:text-gray-400">
            {rental.customerName} ·{' '}
            <a
              href={`tel:${rental.customerPhone}`}
              className="font-mono text-brand-600 hover:underline dark:text-brand-300"
            >
              {rental.customerPhone}
            </a>
            {' · '}
            <Link
              href={`/stations/${rental.stationId}`}
              className="hover:underline"
            >
              {rental.stationName}
            </Link>
            {rental.partnerName && <> · referred by {rental.partnerName}</>}
          </p>
        </div>
        <div className="text-right">
          <div className="label-cap">
            {rental.returnedAt ? 'Came back' : rental.status === 'out' ? 'Due back' : 'Starts'}
          </div>
          <div className="mt-1 font-mono text-theme-sm font-semibold tabular text-gray-900 dark:text-white">
            <When at={rental.returnedAt ?? (rental.status === 'out' ? rental.dueAt : rental.startAt)} />
          </div>
          {!rental.returnedAt && (
            <div
              className={`mt-0.5 font-mono text-[11px] ${
                gap.late
                  ? 'font-semibold text-error-600 dark:text-error-300'
                  : 'text-gray-500 dark:text-gray-400'
              }`}
            >
              {gap.late ? `${gap.text} late` : `${gap.text} to go`}
            </div>
          )}
        </div>
      </header>

      <Panel title="Money">
        <div className="grid grid-cols-2 gap-x-6 gap-y-6 sm:grid-cols-3 lg:grid-cols-5">
          <Readout
            label="Priced"
            value={<Money cents={rental.priceCents} />}
            against={`${rental.vehicleTypeName}, ${Math.max(
              1,
              Math.ceil((rental.dueAt.getTime() - rental.startAt.getTime()) / 3_600_000),
            )} h booked`}
          />
          <Readout
            label="Delivery"
            value={
              rental.deliveryFeeCents === 0 ? (
                rental.pickup === 'delivery' ? 'free' : '—'
              ) : (
                <Money cents={rental.deliveryFeeCents} />
              )
            }
            against={
              rental.pickup === 'delivery'
                ? rental.deliveryFeeCents === 0
                  ? 'inside the free zone'
                  : 'zone fee'
                : 'collected at the station'
            }
          />
          <Readout
            label="Late fee"
            value={
              rental.lateFeeCents > 0 ? (
                <Money cents={rental.lateFeeCents} />
              ) : projected && projected.cents > 0 ? (
                <span className="text-orange-600 dark:text-orange-300">
                  <Money cents={projected.cents} />
                </span>
              ) : (
                '—'
              )
            }
            against={
              rental.lateFeeCents > 0
                ? 'charged at return'
                : projected && projected.cents > 0
                  ? `would be, ${projected.hoursLate} h late${projected.capped ? ', capped' : ''}`
                  : 'nothing late'
            }
            state={rental.lateFeeCents > 0 || (projected?.cents ?? 0) > 0 ? 'warn' : 'neutral'}
          />
          <Readout
            label="Taken"
            value={<Money cents={money.takenCents} />}
            against={`${paid.length} ${paid.length === 1 ? 'entry' : 'entries'} on the ledger`}
          />
          <Readout
            label={money.owedCents > 0 ? 'Still owed' : 'Settled'}
            value={<Money cents={Math.abs(money.owedCents)} />}
            against={
              money.depositHeldCents > 0
                ? (
                    <>
                      plus a deposit of <Money cents={money.depositHeldCents} /> held
                    </>
                  )
                : 'no deposit held'
            }
            state={money.owedCents > 0 ? 'warn' : 'good'}
          />
        </div>
      </Panel>

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <Panel
            title="What happened"
            note="Append-only. The status above is the fold of these rows, not a field somebody set."
          >
            {events.length === 0 ? (
              <Empty
                what="No events."
                how="Every rental has at least a request event, so an empty ledger here means something went wrong writing it."
              />
            ) : (
              <ol className="relative space-y-4 border-l border-gray-200 pl-5 dark:border-gray-800">
                {events.map((event) => (
                  <li key={event.id} className="relative">
                    <span
                      aria-hidden
                      className="absolute top-1.5 -left-[1.4rem] size-2 rounded-full bg-brand-500"
                    />
                    <div className="flex flex-wrap items-baseline gap-x-3">
                      <span className="text-theme-sm font-medium text-gray-900 dark:text-white">
                        {EVENT_WORD[event.kind] ?? event.kind}
                      </span>
                      <span className="font-mono text-[11px] text-gray-500 tabular dark:text-gray-400">
                        <When at={event.at} />
                      </span>
                    </div>
                    {(event.odometerKm !== null ||
                      event.fuelPct !== null ||
                      event.chargePct !== null) && (
                      <p className="mt-0.5 font-mono text-[11px] text-gray-600 tabular dark:text-gray-400">
                        {event.odometerKm !== null && (
                          <>{event.odometerKm.toLocaleString('en-GB')} km</>
                        )}
                        {event.fuelPct !== null && <> · fuel {event.fuelPct}%</>}
                        {event.chargePct !== null && <> · charge {event.chargePct}%</>}
                      </p>
                    )}
                    {event.note && (
                      <p className="mt-0.5 max-w-prose text-theme-xs text-gray-600 dark:text-gray-400">
                        {event.note}
                      </p>
                    )}
                  </li>
                ))}
              </ol>
            )}
          </Panel>

          <Panel title="Payments" flush>
            {paid.length === 0 ? (
              <Empty
                what="No money recorded against this rental."
                how="Record what is taken at the counter — Ascendry keeps the ledger, it does not take the card."
              />
            ) : (
              <table className="min-w-full tabular">
                <thead className="border-b border-gray-200 dark:border-gray-800">
                  <tr className="text-left text-theme-xs font-medium text-gray-500 dark:text-gray-400">
                    <th className="px-5 py-2.5 font-normal">When</th>
                    <th className="px-5 py-2.5 font-normal">For</th>
                    <th className="px-5 py-2.5 font-normal">How</th>
                    <th className="px-5 py-2.5 font-normal">Reference</th>
                    <th className="px-5 py-2.5 text-right font-normal">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {paid.map((payment) => (
                    <tr
                      key={payment.id}
                      className="border-b border-gray-100 last:border-0 dark:border-gray-800/60"
                    >
                      <td className="px-5 py-2.5 text-theme-xs">
                        <When at={payment.takenAt} />
                      </td>
                      <td className="px-5 py-2.5 text-theme-sm text-gray-900 dark:text-white">
                        {payment.kind.replace('_', ' ')}
                      </td>
                      <td className="px-5 py-2.5 text-theme-xs text-gray-600 dark:text-gray-400">
                        {payment.method}
                      </td>
                      <td className="px-5 py-2.5 font-mono text-[11px] text-gray-500 dark:text-gray-400">
                        {payment.reference || '—'}
                      </td>
                      <td
                        className={`px-5 py-2.5 text-right font-mono text-theme-xs ${
                          payment.amountCents < 0
                            ? 'text-error-600 dark:text-error-300'
                            : ''
                        }`}
                      >
                        {payment.amountCents < 0 && '−'}
                        <Money cents={Math.abs(payment.amountCents)} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Panel>

          {custody.length > 0 && (
            <Panel
              title="Documents in custody"
              note={
                openCustody.length > 0
                  ? 'Somebody’s identity document is in a station drawer. It is theirs, and it has to go back.'
                  : 'All handed back.'
              }
            >
              <ul className="space-y-2.5">
                {custody.map((row) => (
                  <li key={row.id} className="text-theme-sm">
                    <span className="text-gray-900 dark:text-white">
                      {row.documentKind.replace('_', ' ')}
                    </span>
                    <span className="ml-2 font-mono text-[11px] text-gray-500 tabular dark:text-gray-400">
                      taken <When at={row.takenAt} />
                      {row.returnedAt ? (
                        <>
                          {' · returned '}
                          <When at={row.returnedAt} />
                        </>
                      ) : (
                        <span className="ml-1 text-orange-600 dark:text-orange-300">
                          · still held
                        </span>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </div>

        <div className="space-y-5">
          {counter && (
            <Panel
              title="At the counter"
              note={
                rental.status === 'requested'
                  ? 'Confirming assigns a machine and takes it out of availability.'
                  : rental.status === 'confirmed'
                    ? 'Record the condition as it leaves. A dispute later argues with this reading.'
                    : rental.status === 'out'
                      ? 'Taking it back computes the late fee and releases the machine.'
                      : undefined
              }
            >
              <CounterActions
                rental={rental}
                free={free}
                stations={stations}
                electric={electric}
              />
            </Panel>
          )}

          <Panel title="Rider">
            <div className="space-y-3">
              <div>
                <div className="label-cap">Licence standing</div>
                <p
                  className={`mt-1 text-theme-sm ${
                    standing.standing === 'ok'
                      ? 'text-success-700 dark:text-success-300'
                      : standing.standing === 'unknown'
                        ? 'text-gray-700 dark:text-gray-300'
                        : 'text-error-600 dark:text-error-300'
                  }`}
                >
                  {STANDING_WORD[standing.standing]}
                </p>
                <p className="mt-0.5 text-theme-xs text-gray-500 dark:text-gray-400">
                  {standing.detail}
                </p>
              </div>

              {type && (
                <div className="border-t border-gray-200 pt-3 dark:border-gray-800">
                  <div className="label-cap">This machine requires</div>
                  <p className="mt-1 text-theme-sm text-gray-800 dark:text-gray-200">
                    {type.licenceRequired
                      ? `A licence${type.licenceClass ? `, class ${type.licenceClass}` : ''}`
                      : 'No licence'}
                    {type.engineCc !== null && ` · ${type.engineCc} cc`}
                  </p>
                  <p className="mt-0.5 text-theme-xs text-gray-500 dark:text-gray-400">
                    {type.helmetCount} {type.helmetCount === 1 ? 'helmet' : 'helmets'} handed
                    out · deposit <Money cents={type.depositCents} />
                  </p>
                </div>
              )}

              <div className="border-t border-gray-200 pt-3 dark:border-gray-800">
                <Link
                  href={`/customers/${rental.customerId}`}
                  className="label-cap-sm text-brand-600 hover:underline dark:text-brand-300"
                >
                  This customer&rsquo;s history
                </Link>
              </div>
            </div>
          </Panel>

          {canViewDocuments(principal) && documents.length > 0 && (
            <Panel
              title="Documents on file"
              note="Only the last four digits are kept. Images are deleted on a schedule."
            >
              <ul className="space-y-3">
                {documents.map((document) => (
                  <li key={document.id}>
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-theme-sm text-gray-900 dark:text-white">
                        {document.kind.replace('_', ' ')}
                      </span>
                      <DocumentStatusChip status={document.status} />
                    </div>
                    <p className="mt-0.5 font-mono text-[11px] text-gray-500 tabular dark:text-gray-400">
                      {document.numberLast4 ? `···· ${document.numberLast4}` : 'no number recorded'}
                      {document.licenceClass && ` · class ${document.licenceClass}`}
                      {document.expiresAt && ` · expires ${document.expiresAt}`}
                      {!document.hasImage && ' · image deleted'}
                    </p>
                  </li>
                ))}
              </ul>
            </Panel>
          )}

          {counter && rental.status !== 'declined' && rental.status !== 'cancelled' && (
            <Panel title="Record money">
              <PaymentForm
                rental={rental}
                owedCents={money.owedCents}
                depositCents={rental.depositCents}
              />
            </Panel>
          )}
        </div>
      </div>
    </div>
  );
}
