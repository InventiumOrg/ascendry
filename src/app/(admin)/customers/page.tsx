import Link from 'next/link';
import type { Metadata } from 'next';

import { Empty, Panel } from '@/components/common/Panel';
import { When } from '@/components/common/When';
import { requireScreenPrincipal } from '@/lib/data-server';
import { listCustomers } from '@/server/customers';

export const metadata: Metadata = {
  title: 'Customers · Ascendry',
  description: 'Everybody who has rented, by phone number.',
};

/**
 * The customer list, keyed in practice by phone number.
 *
 * Phone is the identity that matters here: a guest booking has no account, and
 * the same person coming back a month later is recognised by the number they
 * give at the counter. Email is optional and often absent.
 */
export default async function CustomersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const principal = await requireScreenPrincipal();
  const params = await searchParams;
  const customers = await listCustomers(principal, {
    search: params.q || undefined,
    limit: 200,
  });

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-title-sm font-semibold text-gray-900 dark:text-gray-100">Customers</h1>
        <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
          {customers.length} on record. A guest booking creates one too — the
          phone number is what joins a returning rider to their history.
        </p>
      </header>

      <Panel flush>
        <form className="flex items-end gap-2 border-b border-gray-200 px-5 py-4 dark:border-gray-800">
          <label className="block">
            <span className="label-cap">Search</span>
            <input
              type="search"
              name="q"
              defaultValue={params.q ?? ''}
              placeholder="Name, phone or email"
              className="mt-1.5 w-64 border border-gray-300 px-3 py-2 text-theme-sm dark:border-gray-700 dark:bg-gray-900 dark:text-white"
            />
          </label>
          <button
            type="submit"
            className="label-cap-sm border border-gray-300 px-4 py-2.5 font-medium hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-white/5"
          >
            Find
          </button>
        </form>

        {customers.length === 0 ? (
          <Empty
            what="Nobody matches."
            how="Customers are created by bookings, at the counter or from the storefront — there is nothing to add here by hand."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full tabular">
              <thead className="border-b border-gray-200 dark:border-gray-800">
                <tr className="text-left text-theme-xs font-medium text-gray-500 dark:text-gray-400">
                  <th className="px-5 py-2.5 font-normal">Name</th>
                  <th className="px-5 py-2.5 font-normal">Phone</th>
                  <th className="px-5 py-2.5 font-normal">Email</th>
                  <th className="px-5 py-2.5 font-normal">Account</th>
                  <th className="px-5 py-2.5 font-normal">First seen</th>
                </tr>
              </thead>
              <tbody>
                {customers.map((customer) => (
                  <tr
                    key={customer.id}
                    className="border-b border-gray-100 last:border-0 dark:border-gray-800/60"
                  >
                    <td className="px-5 py-2.5 text-theme-sm">
                      <Link
                        href={`/customers/${customer.id}`}
                        className="font-medium text-brand-600 hover:underline dark:text-brand-300"
                      >
                        {customer.name || 'No name given'}
                      </Link>
                    </td>
                    <td className="px-5 py-2.5 font-mono text-theme-xs">
                      {customer.phone}
                    </td>
                    <td className="px-5 py-2.5 text-theme-xs text-gray-600 dark:text-gray-400">
                      {customer.email || '—'}
                    </td>
                    <td className="px-5 py-2.5 text-theme-xs">
                      {customer.clerkUserId ? (
                        <span className="text-success-600 dark:text-success-300">
                          signed up
                        </span>
                      ) : (
                        <span className="text-gray-500 dark:text-gray-400">guest</span>
                      )}
                    </td>
                    <td className="px-5 py-2.5 font-mono text-theme-xs text-gray-600 dark:text-gray-400">
                      <When at={customer.createdAt} mode="date" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}
