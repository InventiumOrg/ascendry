import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';

import CurrencyBoundary from '@/components/common/CurrencyBoundary';
import { Money } from '@/components/common/Money';
import PrintButton from '@/components/common/PrintButton';
import RateNote from '@/components/common/RateNote';
import { Panel, Readout } from '@/components/common/Panel';
import { FlowChip, RentalStatusChip } from '@/components/common/StatusChip';
import { When, describeGap } from '@/components/common/When';
import { rentalByReference } from '@/server/rentals';
import { tenantOfId } from '@/server/principal';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('myBooking');
  return {
    title: t('metaTitle'),
    // A booking page must never be indexed: the reference is the credential.
    robots: { index: false, follow: false },
  };
}

/**
 * The statuses this page has a sentence for. The status itself is a domain
 * value and stays in English in the database; only the pair of sentences it
 * maps to is translated, with `<status>Head` / `<status>Body` in the catalogue.
 */
const SAID = [
  'requested',
  'confirmed',
  'out',
  'returned',
  'declined',
  'cancelled',
  'no_show',
] as const;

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

  const [operator, t] = await Promise.all([
    tenantOfId(rental.tenantId),
    getTranslations('myBooking'),
  ]);
  const now = new Date();
  const known = (SAID as readonly string[]).includes(rental.status);
  const says = known
    ? { head: t(`${rental.status}Head`), body: t(`${rental.status}Body`) }
    : { head: rental.status, body: t('unknownBody') };

  const owing =
    rental.priceCents + rental.deliveryFeeCents + rental.lateFeeCents - rental.takenCents;
  const gap = describeGap(now, rental.returnedAt ?? rental.dueAt);
  const live = ['requested', 'confirmed', 'out'].includes(rental.status);

  return (
    <CurrencyBoundary>
      <div className="print-record min-h-screen bg-gray-50 dark:bg-gray-950">
      <header className="border-b border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <div>
            <span className="block text-theme-xl font-bold tracking-tight text-gray-900 dark:text-white">
              {operator?.name ?? t('yourBooking')}
            </span>
            <span className="label-cap">
              {t('bookingReference', { reference: rental.reference })}
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {/* Only a confirmed booking is worth carrying: a request has no
                machine held against it, and anything past `out` is a receipt
                for something already collected. The paper exists for one
                moment — the counter, at pickup. */}
            {rental.status === 'confirmed' && <PrintButton label={t('print')} />}
            {operator?.slug && (
              <Link
                href={`/s/${operator.slug}`}
                className="print-hide label-cap-sm border border-gray-300 px-4 py-2.5 font-medium hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-white/5"
              >
                {t('bookAnother')}
              </Link>
            )}
          </div>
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

        <Panel title={t('machineAndDates')}>
          <div className="grid grid-cols-2 gap-6 sm:grid-cols-4">
            <Readout
              label={t('machine')}
              value={<span className="text-theme-xl">{rental.vehicleTypeName}</span>}
              against={
                rental.plate ? t('plate', { plate: rental.plate }) : t('plateLater')
              }
            />
            <Readout
              label={t('from')}
              value={<span className="text-theme-xl"><When at={rental.startAt} /></span>}
              against={
                rental.pickup === 'delivery'
                  ? t('broughtToYou')
                  : t('collectAt', { station: rental.stationName })
              }
            />
            <Readout
              label={rental.returnedAt ? t('returned') : t('backBy')}
              value={
                <span className="text-theme-xl">
                  <When at={rental.returnedAt ?? rental.dueAt} />
                </span>
              }
              against={
                rental.returnedAt
                  ? t('closed')
                  : rental.dropoff === 'collection'
                    ? t('weCollectIt')
                    : t('dropAt', { station: rental.stationName })
              }
              state={live && gap.late ? 'breach' : 'neutral'}
            />
            {/* The one reading on this page that is true only while you are
                looking at it. "2 days until it is due back" is wrong the
                morning after it is printed, and a renter at the counter with
                stale paper argues from it. The dates either side of it are
                fixed, so the paper keeps those and drops this. */}
            <div className="print-hide min-w-0">
              <Readout
                label={t('clock')}
                value={
                  <span className="text-theme-xl">
                    {rental.returnedAt ? '—' : gap.text}
                  </span>
                }
                against={
                  rental.returnedAt
                    ? t('nothingRunning')
                    : gap.late
                      ? t('pastReturn')
                      : t('untilDue')
                }
                state={live && gap.late ? 'breach' : 'neutral'}
              />
            </div>
          </div>
        </Panel>

        <Panel title={t('money')}>
          <div className="grid grid-cols-2 gap-6 sm:grid-cols-4">
            <Readout
              label={t('theRental')}
              value={<Money cents={rental.priceCents} />}
              against={t('forTheDates')}
            />
            <Readout
              label={t('delivery')}
              value={
                rental.deliveryFeeCents === 0 ? (
                  rental.pickup === 'delivery' ? t('deliveryFree') : '—'
                ) : (
                  <Money cents={rental.deliveryFeeCents} />
                )
              }
              against={
                rental.pickup === 'delivery'
                  ? rental.deliveryFeeCents === 0
                    ? t('insideFreeZone')
                    : t('byDistance')
                  : t('youCollectIt')
              }
            />
            <Readout
              label={t('lateFee')}
              value={
                rental.lateFeeCents > 0 ? <Money cents={rental.lateFeeCents} /> : '—'
              }
              against={
                rental.lateFeeCents > 0 ? t('chargedOnReturn') : t('nothingLate')
              }
              state={rental.lateFeeCents > 0 ? 'warn' : 'neutral'}
            />
            <Readout
              label={owing > 0 ? t('stillToPay') : t('settled')}
              value={<Money cents={Math.abs(owing)} />}
              against={
                rental.status === 'returned'
                  ? owing > 0
                    ? t('outstanding')
                    : t('nothingOwed')
                  : (
                      <>
                        {t('plusDepositBefore')}{' '}
                        <Money cents={rental.depositCents} />{' '}
                        {t('plusDepositAfter')}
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
            {owing > 0 ? t('settleAtStation') : t('nothingOutstanding')}
          </p>
        </Panel>

        {rental.status === 'confirmed' && rental.flow === 'traditional' && (
          <Panel title={t('bringTheseTitle')}>
            <ul className="list-inside list-disc space-y-1.5 text-theme-sm text-gray-800 dark:text-gray-200">
              <li>{t('bringIdCard')}</li>
              <li>{t('bringLicence')}</li>
            </ul>
            <p className="mt-3 max-w-prose text-theme-xs text-gray-600 dark:text-gray-400">
              {t('bringTheseNote')}
            </p>
          </Panel>
        )}

        {rental.heldDocuments > 0 && (
          <Panel title={t('heldTitle')}>
            <p className="max-w-prose text-theme-sm text-gray-800 dark:text-gray-200">
              {t('heldBody', { count: rental.heldDocuments })}
            </p>
          </Panel>
        )}

        <Panel title={t('stationTitle')}>
          <p className="text-theme-sm text-gray-800 dark:text-gray-200">
            {rental.stationName}
          </p>
          <p className="mt-3 max-w-prose text-theme-xs text-gray-500 dark:text-gray-400">
            {t.rich('keepReference', {
              reference: rental.reference,
              code: (chunks) => <span className="font-mono">{chunks}</span>,
            })}
          </p>
        </Panel>
      </main>
      </div>
    </CurrencyBoundary>
  );
}
