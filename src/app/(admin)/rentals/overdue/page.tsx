import Link from 'next/link';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { Money } from '@/components/common/Money';
import { Empty, Panel, Readout } from '@/components/common/Panel';
import { When, describeGap } from '@/components/common/When';
import { requireScreenPrincipal } from '@/lib/data-server';
import { listRentals } from '@/server/rentals';
import { HOUR_MS } from '@/server/shared';

export const metadata: Metadata = {
  title: 'Overdue · Ascendry',
  description: 'Machines past their return time, longest first.',
};

/**
 * What is late, and who to ring.
 *
 * Ordered by how late rather than by when it was due, because the oldest
 * overdue rental is the one least likely to come back on its own. The late fee
 * is shown as what it *will* be rather than as a charge already made: nothing is
 * owed until the machine is actually returned and the fee is computed from the
 * rate in force when the rental started.
 */
export default async function OverduePage() {
  const principal = await requireScreenPrincipal();
  const t = await getTranslations('admin.rentals.overdue');
  const now = new Date();
  const overdue = await listRentals(principal, { overdue: true, limit: 200 });

  const ordered = [...overdue].sort((a, b) => a.dueAt.getTime() - b.dueAt.getTime());
  const beyondADay = ordered.filter(
    (rental) => now.getTime() - rental.dueAt.getTime() > 24 * HOUR_MS,
  );
  const exposure = ordered.reduce(
    (sum, rental) => sum + rental.depositCents - rental.takenCents,
    0,
  );
  const held = ordered.reduce((sum, rental) => sum + rental.heldDocuments, 0);

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-title-sm font-semibold text-gray-900 dark:text-gray-100">{t('heading')}</h1>
        <p className="mt-1 max-w-prose text-sm text-gray-600 dark:text-gray-400">
          {t('intro')}
        </p>
      </header>

      <Panel title={t('exposureTitle')}>
        <div className="grid grid-cols-2 gap-6 sm:grid-cols-4">
          <Readout
            label={t('overdueLabel')}
            value={ordered.length}
            against={t('overdueAgainst')}
            state={ordered.length === 0 ? 'good' : 'breach'}
          />
          <Readout
            label={t('overDayLabel')}
            value={beyondADay.length}
            against={t('overDayAgainst')}
            state={beyondADay.length === 0 ? 'good' : 'breach'}
          />
          <Readout
            label={t('depositNotCovering')}
            value={<Money cents={Math.max(0, exposure)} short />}
            against={t('depositNotCoveringAgainst')}
          />
          <Readout
            label={t('documentsHeld')}
            value={held}
            against={t('documentsHeldAgainst')}
          />
        </div>
      </Panel>

      <Panel flush>
        {ordered.length === 0 ? (
          <Empty what={t('emptyWhat')} how={t('emptyHow')} />
        ) : (
          <ul className="divide-y divide-gray-100 dark:divide-gray-800/60">
            {ordered.map((rental) => {
              const gap = describeGap(now, rental.dueAt);
              const owing =
                rental.priceCents +
                rental.deliveryFeeCents +
                rental.lateFeeCents -
                rental.takenCents;
              return (
                <li key={rental.id} className="px-5 py-4">
                  <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
                    <div className="min-w-0">
                      <p className="text-theme-sm">
                        <Link
                          href={`/rentals/${rental.id}`}
                          className="font-mono font-medium text-error-600 hover:underline dark:text-error-300"
                        >
                          {rental.reference}
                        </Link>
                        <span className="ml-2 font-semibold text-gray-900 dark:text-white">
                          {t('lateBy', { text: gap.text })}
                        </span>
                        <span className="ml-2 text-gray-600 dark:text-gray-400">
                          {t.rich('dueAt', { when: () => <When at={rental.dueAt} /> })}
                        </span>
                      </p>
                      <p className="mt-1 text-theme-sm text-gray-700 dark:text-gray-300">
                        {rental.plate ?? rental.vehicleTypeName} ·{' '}
                        {rental.customerName}{' '}
                        <a
                          href={`tel:${rental.customerPhone}`}
                          className="font-mono text-brand-600 hover:underline dark:text-brand-300"
                        >
                          {rental.customerPhone}
                        </a>
                        {' · '}
                        {rental.stationName}
                      </p>
                      {rental.heldDocuments > 0 && (
                        <p className="mt-1 text-theme-xs text-orange-600 dark:text-orange-300">
                          {t('heldDocuments', { count: rental.heldDocuments })}
                        </p>
                      )}
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="label-cap">{t('owingNow')}</div>
                      <div className="mt-0.5 font-mono text-theme-sm font-semibold tabular text-gray-900 dark:text-white">
                        <Money cents={Math.max(0, owing)} />
                      </div>
                      <div className="mt-0.5 font-mono text-[11px] text-gray-500 dark:text-gray-400">
                        {t.rich('depositLine', { deposit: () => <Money cents={rental.depositCents} /> })}
                      </div>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
    </div>
  );
}
