import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';

import CurrencyBoundary from '@/components/common/CurrencyBoundary';
import { Money } from '@/components/common/Money';
import RateNote from '@/components/common/RateNote';
import { Panel, Readout } from '@/components/common/Panel';
import { FlowChip, RentalStatusChip } from '@/components/common/StatusChip';
import { When, describeGap } from '@/components/common/When';
import { rentalByReference } from '@/server/rentals';
import { tenantOfId } from '@/server/principal';

export const metadata: Metadata = {
  title: 'Your booking · Ascendry',
  // A booking page must never be indexed: the reference is the credential.
  robots: { index: false, follow: false },
};

const SAYS: Record<string, { head: string; body: string }> = {
  requested: {
    head: 'Asked for, not confirmed yet',
    body: 'The station has your request and will confirm a machine for it. Nothing is held for you until they do.',
  },
  confirmed: {
    head: 'Confirmed — a machine is held for you',
    body: 'It is yours for the dates below. Collect it at the station, or wait for it if you asked for delivery.',
  },
  out: {
    head: 'You have it',
    body: 'Bring it back by the time below. Later than that and a late fee is charged, capped at one day’s rate for each whole day.',
  },
  returned: {
    head: 'Returned — this is closed',
    body: 'Thank you. Anything held as a deposit or as a document should have been given back to you.',
  },
  declined: {
    head: 'Declined',
    body: 'The station could not take this one. The reason they gave is below.',
  },
  cancelled: {
    head: 'Cancelled',
    body: 'This booking is no longer live. Nothing is held and nothing is owed.',
  },
  no_show: {
    head: 'Recorded as a no-show',
    body: 'The machine was held and nobody collected it. Ring the station if that is wrong.',
  },
};

/**
 * A customer's own booking, reached by its reference.
 *
 * **The reference is the credential.** It is globally unique, so this page needs
 * no operator in its path and no session; it is generated from an alphabet with
 * the confusable characters removed, so somebody reading it down a phone gets it
 * right. `robots: noindex` is not decoration — a search engine that crawled one
 * of these would publish it.
 *
 * What is deliberately *not* here: the customer's own phone number and email,
 * and any document detail. A link forwarded to the wrong person should reveal a
 * booking, not an identity.
 */
export default async function BookingPage({
  params,
}: {
  params: Promise<{ reference: string }>;
}) {
  const { reference } = await params;
  const rental = await rentalByReference(reference.toUpperCase());
  if (!rental) notFound();

  const operator = await tenantOfId(rental.tenantId);
  const now = new Date();
  const says = SAYS[rental.status] ?? {
    head: rental.status,
    body: 'Ring the station if you are not sure what this means.',
  };

  const owing =
    rental.priceCents + rental.deliveryFeeCents + rental.lateFeeCents - rental.takenCents;
  const gap = describeGap(now, rental.returnedAt ?? rental.dueAt);
  const live = ['requested', 'confirmed', 'out'].includes(rental.status);

  return (
    <CurrencyBoundary>
      <div className="min-h-screen bg-gray-50 dark:bg-gray-950">
      <header className="border-b border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <div>
            <span className="block text-theme-xl font-bold tracking-tight text-gray-900 dark:text-white">
              {operator?.name ?? 'Your booking'}
            </span>
            <span className="label-cap">Booking {rental.reference}</span>
          </div>
          {operator?.slug && (
            <Link
              href={`/s/${operator.slug}`}
              className="label-cap-sm border border-gray-300 px-4 py-2.5 font-medium hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-white/5"
            >
              Book another
            </Link>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-5 px-4 py-6 sm:px-6 sm:py-8">
        <Panel>
          <div className="flex flex-wrap items-center gap-3">
            <RentalStatusChip status={rental.status} />
            <FlowChip flow={rental.flow} />
          </div>
          <h1 className="mt-3 text-title-sm font-semibold text-gray-900 dark:text-gray-100">
            {says.head}
          </h1>
          <p className="mt-2 max-w-prose text-sm text-gray-700 dark:text-gray-300">
            {says.body}
          </p>
          {rental.note && (
            <p className="mt-3 border-l-2 border-gray-300 pl-3 text-theme-sm text-gray-600 dark:border-gray-700 dark:text-gray-400">
              {rental.note}
            </p>
          )}
        </Panel>

        <Panel title="The machine and the dates">
          <div className="grid grid-cols-2 gap-6 sm:grid-cols-4">
            <Readout
              label="Machine"
              value={<span className="text-theme-xl">{rental.vehicleTypeName}</span>}
              against={rental.plate ? `plate ${rental.plate}` : 'assigned when confirmed'}
            />
            <Readout
              label="From"
              value={<span className="text-theme-xl"><When at={rental.startAt} /></span>}
              against={
                rental.pickup === 'delivery'
                  ? 'brought to your address'
                  : `collect at ${rental.stationName}`
              }
            />
            <Readout
              label={rental.returnedAt ? 'Returned' : 'Back by'}
              value={
                <span className="text-theme-xl">
                  <When at={rental.returnedAt ?? rental.dueAt} />
                </span>
              }
              against={
                rental.returnedAt
                  ? 'closed'
                  : rental.dropoff === 'collection'
                    ? 'we come and collect it'
                    : `drop at ${rental.stationName}`
              }
              state={live && gap.late ? 'breach' : 'neutral'}
            />
            <Readout
              label="Clock"
              value={
                <span className="text-theme-xl">
                  {rental.returnedAt ? '—' : gap.text}
                </span>
              }
              against={
                rental.returnedAt
                  ? 'nothing running'
                  : gap.late
                    ? 'past the return time'
                    : 'until it is due back'
              }
              state={live && gap.late ? 'breach' : 'neutral'}
            />
          </div>
        </Panel>

        <Panel title="Money">
          <div className="grid grid-cols-2 gap-6 sm:grid-cols-4">
            <Readout
              label="The rental"
              value={<Money cents={rental.priceCents} />}
              against="for the dates above"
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
                    ? 'you are inside the free zone'
                    : 'by distance from the station'
                  : 'you are collecting it'
              }
            />
            <Readout
              label="Late fee"
              value={
                rental.lateFeeCents > 0 ? <Money cents={rental.lateFeeCents} /> : '—'
              }
              against={
                rental.lateFeeCents > 0
                  ? 'charged on return'
                  : 'nothing late so far'
              }
              state={rental.lateFeeCents > 0 ? 'warn' : 'neutral'}
            />
            <Readout
              label={owing > 0 ? 'Still to pay' : 'Settled'}
              value={<Money cents={Math.abs(owing)} />}
              against={
                rental.status === 'returned'
                  ? owing > 0
                    ? 'outstanding'
                    : 'nothing owed'
                  : (
                      <>
                        plus <Money cents={rental.depositCents} /> deposit,
                        returned to you
                      </>
                    )
              }
              state={owing > 0 ? 'warn' : 'good'}
            />
          </div>
          <RateNote className="mt-4" />

          {/* Said once, plainly. Nothing in this product charges a card: the
              ledger records what was owed and what was received, and a renter
              who believes they have already paid finds out otherwise at the
              counter, which is the worst possible moment. */}
          <p className="mt-4 max-w-prose text-theme-xs text-gray-600 dark:text-gray-400">
            {owing > 0
              ? 'Nothing has been charged to a card. You settle this at the station when you collect the machine — cash, card or transfer, whichever the counter takes.'
              : 'Nothing is outstanding. No card was charged online; what is recorded here is what the station received.'}
          </p>
        </Panel>

        {rental.status === 'confirmed' && rental.flow === 'traditional' && (
          <Panel title="Bring these with you">
            <ul className="list-inside list-disc space-y-1.5 text-theme-sm text-gray-800 dark:text-gray-200">
              <li>Your national ID card</li>
              <li>Your driving licence</li>
            </ul>
            <p className="mt-3 max-w-prose text-theme-xs text-gray-600 dark:text-gray-400">
              The station keeps one of them while you have the machine and gives
              it back when you return it. Arriving without them is the commonest
              reason a booking cannot go ahead, so it is worth checking now.
            </p>
          </Panel>
        )}

        {rental.heldDocuments > 0 && (
          <Panel title="They are holding your document">
            <p className="max-w-prose text-theme-sm text-gray-800 dark:text-gray-200">
              {rental.heldDocuments === 1
                ? 'One of your identity documents is at the station'
                : `${rental.heldDocuments} of your identity documents are at the station`}{' '}
              against this booking. Ask for{' '}
              {rental.heldDocuments === 1 ? 'it' : 'them'} back when you return
              the machine — and if you have already returned it, ring them.
            </p>
          </Panel>
        )}

        <Panel title="The station">
          <p className="text-theme-sm text-gray-800 dark:text-gray-200">
            {rental.stationName}
          </p>
          <p className="mt-3 max-w-prose text-theme-xs text-gray-500 dark:text-gray-400">
            Keep this reference — <span className="font-mono">{rental.reference}</span> —
            to find this page again. Anyone with it can read this booking, so
            treat it as you would a ticket.
          </p>
        </Panel>
      </main>
      </div>
    </CurrencyBoundary>
  );
}
