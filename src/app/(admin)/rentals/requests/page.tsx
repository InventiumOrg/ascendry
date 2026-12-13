import type { Metadata } from 'next';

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
        <h1 className="text-title-sm font-semibold text-gray-900 dark:text-gray-100">Requests</h1>
        <p className="mt-1 max-w-prose text-sm text-gray-600 dark:text-gray-400">
          A request holds nothing. No machine is reserved until one of these is
          confirmed, so two requests can be chasing the same scooter — the second
          to be confirmed will be told so.
        </p>
      </header>

      <Panel title="The queue">
        <div className="grid grid-cols-2 gap-6 sm:grid-cols-4">
          <Readout
            label="Waiting"
            value={requests.length}
            against="on a decision"
            state={requests.length === 0 ? 'good' : 'warn'}
          />
          <Readout
            label="Starting within a day"
            value={starting.length}
            against="confirm these first"
            state={starting.length === 0 ? 'neutral' : 'warn'}
          />
          <Readout
            label="Start time already passed"
            value={lapsed.length}
            against="the customer is waiting, or gone"
            state={lapsed.length === 0 ? 'good' : 'breach'}
          />
          <Readout
            label="Longest wait"
            value={requests.length === 0 ? '—' : `${waitedHours} h`}
            against={oldest ? `${oldest.reference}, still unanswered` : 'nothing waiting'}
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
            what: 'Nothing is waiting.',
            how: 'Requests from the storefront and from partners land here. Confirming one assigns a machine and takes it out of availability.',
          }}
        />
      </Panel>
    </div>
  );
}
