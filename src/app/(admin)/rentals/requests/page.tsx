import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { Panel, Readout } from '@/components/common/Panel';
import { requireScreenPrincipal } from '@/lib/data-server';
import { listRentals } from '@/server/rentals';
import { HOUR_MS } from '@/server/shared';

import RentalTable from '../RentalTable';

export const metadata: Metadata = {
  title: 'Requests · Ascendry',
  description: 'Bookings waiting on a decision.',
};

/**
 * The queue that costs money to leave alone.
 *
 * A request holds no machine: nothing is reserved until somebody confirms it,
 * so two requests for the last scooter are both still live and the second one
 * will fail at confirmation. That is said on the screen, because the alternative
 * is a counter promising a machine twice.
 */
export default async function RequestsPage() {
  const principal = await requireScreenPrincipal();
  const t = await getTranslations('admin.rentals.requests');
  const now = new Date();
  const requests = await listRentals(principal, { status: 'requested', limit: 200 });

  const starting = requests.filter(
    (rental) => rental.startAt.getTime() - now.getTime() < 24 * HOUR_MS,
  );
  const lapsed = requests.filter((rental) => rental.startAt < now);
  const oldest = [...requests].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())[0];
  const waitedHours = oldest
    ? Math.round((now.getTime() - oldest.createdAt.getTime()) / HOUR_MS)
    : 0;

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-title-sm font-semibold text-gray-900 dark:text-gray-100">{t('heading')}</h1>
        <p className="mt-1 max-w-prose text-sm text-gray-600 dark:text-gray-400">
          {t('intro')}
        </p>
      </header>

      <Panel title={t('queueTitle')}>
        <div className="grid grid-cols-2 gap-6 sm:grid-cols-4">
          <Readout
            label={t('waiting')}
            value={requests.length}
            against={t('waitingAgainst')}
            state={requests.length === 0 ? 'good' : 'warn'}
          />
          <Readout
            label={t('startingWithinDay')}
            value={starting.length}
            against={t('confirmTheseFirst')}
            state={starting.length === 0 ? 'neutral' : 'warn'}
          />
          <Readout
            label={t('startPassed')}
            value={lapsed.length}
            against={t('customerWaitingOrGone')}
            state={lapsed.length === 0 ? 'good' : 'breach'}
          />
          <Readout
            label={t('longestWait')}
            value={requests.length === 0 ? '—' : `${waitedHours} h`}
            against={oldest ? t('stillUnanswered', { reference: oldest.reference }) : t('nothingWaiting')}
            state={waitedHours > 12 ? 'breach' : waitedHours > 4 ? 'warn' : 'good'}
          />
        </div>
      </Panel>

      <Panel flush>
        <RentalTable
          rentals={requests}
          now={now}
          hide={['status']}
          empty={{
            what: t('emptyWhat'),
            how: t('emptyHow'),
          }}
        />
      </Panel>
    </div>
  );
}
