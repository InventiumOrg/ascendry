import type { Metadata } from 'next';

import { Money } from '@/components/common/Money';
import { Panel, Readout } from '@/components/common/Panel';
import { requireScreenPrincipal } from '@/lib/data-server';
import { listRentals } from '@/server/rentals';
import { HOUR_MS } from '@/server/shared';

import RentalTable from '../RentalTable';

export const metadata: Metadata = {
  title: 'On the road · Ascendry',
  description: 'Machines out with a customer, and when each is due back.',
};

export default async function OnTheRoadPage() {
  const principal = await requireScreenPrincipal();
  const now = new Date();

  const [out, confirmed] = await Promise.all([
    listRentals(principal, { status: 'out', limit: 300 }),
    listRentals(principal, { status: 'confirmed', limit: 300 }),
  ]);

  const late = out.filter((rental) => rental.dueAt < now);
  const dueToday = out.filter(
    (rental) =>
      rental.dueAt >= now && rental.dueAt.getTime() - now.getTime() < 12 * HOUR_MS,
  );
  const owing = out.reduce((sum, rental) => {
    const due =
      rental.priceCents + rental.deliveryFeeCents + rental.lateFeeCents - rental.takenCents;
    return due > 0 ? sum + due : sum;
  }, 0);
  const held = out.reduce((sum, rental) => sum + rental.heldDocuments, 0);

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-title-sm font-semibold text-gray-900 dark:text-gray-100">
          On the road
        </h1>
        <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
          {out.length} out now, {confirmed.length} confirmed but not yet collected.
        </p>
      </header>

      <Panel title="Out now">
        <div className="grid grid-cols-2 gap-6 sm:grid-cols-4">
          <Readout
            label="Due back within 12 h"
            value={dueToday.length}
            against={`of ${out.length} out`}
          />
          <Readout
            label="Already late"
            value={late.length}
            against={late.length === 0 ? 'nothing overdue' : 'chase these'}
            state={late.length === 0 ? 'good' : 'breach'}
          />
          <Readout
            label="To collect on return"
            value={<Money cents={owing} short />}
            against="priced work not yet paid for"
          />
          <Readout
            label="Documents in a drawer"
            value={held}
            against="physical ID held as collateral"
            state={held > 0 ? 'warn' : 'good'}
          />
        </div>
      </Panel>

      <Panel title="Out with a customer" flush>
        <RentalTable
          rentals={out}
          now={now}
          hide={['status']}
          empty={{
            what: 'Nothing is out.',
            how: 'A rental moves here when the counter hands the machine over, not when it is confirmed.',
          }}
        />
      </Panel>

      <Panel
        title="Confirmed, not yet collected"
        note="A machine is held for each of these and cannot be rented to anybody else."
        flush
      >
        <RentalTable
          rentals={confirmed}
          now={now}
          hide={['status']}
          empty={{
            what: 'Nothing is waiting to be collected.',
            how: 'Confirmed rentals wait here until the counter hands the machine out, or marks a no-show.',
          }}
        />
      </Panel>
    </div>
  );
}
