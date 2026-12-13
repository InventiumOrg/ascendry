import Link from 'next/link';
import type { Metadata } from 'next';

import { Panel } from '@/components/common/Panel';
import { requireScreenPrincipal } from '@/lib/data-server';
import { listRentals, type RentalStatus } from '@/server/rentals';

import RentalTable from './RentalTable';

export const metadata: Metadata = {
  title: 'Rentals · Ascendry',
  description: 'Every rental, and what is still owed on it.',
};

const STATUSES: { key: RentalStatus | 'any'; label: string }[] = [
  { key: 'any', label: 'All' },
  { key: 'requested', label: 'Requested' },
  { key: 'confirmed', label: 'Confirmed' },
  { key: 'out', label: 'On the road' },
  { key: 'returned', label: 'Returned' },
  { key: 'cancelled', label: 'Cancelled' },
  { key: 'declined', label: 'Declined' },
  { key: 'no_show', label: 'No-show' },
];

export default async function RentalsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; q?: string }>;
}) {
  const principal = await requireScreenPrincipal();
  const params = await searchParams;

  const status = STATUSES.find((s) => s.key === params.status && s.key !== 'any')?.key;
  const rentals = await listRentals(principal, {
    status: status as RentalStatus | undefined,
    search: params.q || undefined,
    limit: 300,
  });

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-title-sm font-semibold text-gray-900 dark:text-gray-100">Rentals</h1>
        <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
          {rentals.length} shown, newest first. A rental&rsquo;s state is the fold of
          its event ledger — open one to read the events themselves.
        </p>
      </header>

      <Panel flush>
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-gray-200 px-5 py-4 dark:border-gray-800">
          <nav className="flex flex-wrap gap-1.5">
            {STATUSES.map((option) => {
              const active = (params.status ?? 'any') === option.key;
              return (
                <Link
                  key={option.key}
                  href={
                    option.key === 'any'
                      ? '/rentals'
                      : `/rentals?status=${option.key}`
                  }
                  aria-current={active ? 'page' : undefined}
                  className={`label-cap-sm border px-3 py-1.5 font-medium ${
                    active
                      ? 'border-brand-500 bg-brand-500 text-white'
                      : 'border-gray-300 text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/5'
                  }`}
                >
                  {option.label}
                </Link>
              );
            })}
          </nav>
          <form className="flex items-end gap-2">
            {params.status && <input type="hidden" name="status" value={params.status} />}
            <label className="block">
              <span className="label-cap">Search</span>
              <input
                type="search"
                name="q"
                defaultValue={params.q ?? ''}
                placeholder="Reference, name or phone"
                className="mt-1.5 w-56 border border-gray-300 px-3 py-2 text-theme-sm dark:border-gray-700 dark:bg-gray-900 dark:text-white"
              />
            </label>
            <button
              type="submit"
              className="label-cap-sm border border-gray-300 px-4 py-2.5 font-medium hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-white/5"
            >
              Find
            </button>
          </form>
        </div>

        <RentalTable
          rentals={rentals}
          empty={{
            what: 'No rental matches.',
            how: 'Clear the filter, or take a booking — requests arrive here from the storefront and from partners.',
          }}
        />
      </Panel>
    </div>
  );
}
