import Link from 'next/link';
import type { Metadata } from 'next';

import { Money } from '@/components/common/Money';
import { Empty, Panel } from '@/components/common/Panel';
import RateNote from '@/components/common/RateNote';
import { FlowChip, RentalStatusChip } from '@/components/common/StatusChip';
import { When, describeGap } from '@/components/common/When';
import { claim } from '@/app/actions/account';
import { ActionForm, Field, Submit, inputClass } from '@/components/common/ActionForm';
import { requireRenterUserId } from '@/lib/data-server';
import { customerRecordsForUser } from '@/server/customers';
import { rentalsForUser } from '@/server/rentals';

export const metadata: Metadata = {
  title: 'My rentals · Ascendry',
  robots: { index: false, follow: false },
};

/**
 * A signed-in renter's own rentals, from every business they rented from.
 *
 * This is a *customer's* page: the figures are what they owe, not what the
 * business earned. It asks for a Clerk user id and not a `Principal`, because a
 * renter is a member of nobody's business — the version that asked for one read
 * `customerForUser(principal.tenantId, …)` against a tenant invented for the
 * renter on their way in, and could only ever answer "nothing linked" (issue
 * #2).
 *
 * Somebody who booked as a guest and signed up afterwards claims those bookings
 * with the reference and the phone number they used — both, so a reference
 * overheard once is not enough on its own.
 */
export default async function MyRentalsPage() {
  const userId = await requireRenterUserId();

  // Two reads rather than one: the rentals, and the customer records behind
  // them, which carry the phone numbers this page names.
  const [records, rentals] = await Promise.all([
    customerRecordsForUser(userId),
    rentalsForUser(userId),
  ]);

  const phones = [...new Set(records.map((r) => r.phone).filter(Boolean))];

  const now = new Date();
  const live = rentals.filter((r) => ['requested', 'confirmed', 'out'].includes(r.status));
  const past = rentals.filter((r) => !['requested', 'confirmed', 'out'].includes(r.status));

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-title-sm font-semibold text-gray-900 dark:text-gray-100">
          My rentals
        </h1>
        <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
          {phones.length > 0
            ? `Everything booked under ${phones.join(' and ')}.`
            : 'Nothing is linked to this account yet.'}
        </p>
      </header>

      {live.length > 0 && (
        <Panel title="Live now" flush>
          <ul className="divide-y divide-gray-100 dark:divide-gray-800/60">
            {live.map((rental) => {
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
                      <div className="flex flex-wrap items-center gap-2.5">
                        <Link
                          href={`/r/${rental.reference}`}
                          className="font-mono text-theme-sm font-medium text-brand-600 hover:underline dark:text-brand-300"
                        >
                          {rental.reference}
                        </Link>
                        <RentalStatusChip status={rental.status} />
                        <FlowChip flow={rental.flow} />
                      </div>
                      <p className="mt-1 text-theme-sm text-gray-900 dark:text-white">
                        {rental.plate ?? rental.vehicleTypeName} · {rental.stationName}
                      </p>
                      {/* Which shop. A renter holding rentals at two businesses
                          has no other way to tell these rows apart. */}
                      <p className="mt-0.5 text-theme-xs text-gray-600 dark:text-gray-400">
                        {rental.tenantSlug ? (
                          <Link href={`/s/${rental.tenantSlug}`} className="hover:underline">
                            {rental.tenantName}
                          </Link>
                        ) : (
                          rental.tenantName
                        )}
                      </p>
                      <p className="mt-0.5 font-mono text-[11px] text-gray-600 tabular dark:text-gray-400">
                        <When at={rental.startAt} /> → <When at={rental.dueAt} />
                        <span
                          className={
                            gap.late ? ' font-semibold text-error-600 dark:text-error-300' : ''
                          }
                        >
                          {' · '}
                          {gap.late ? `${gap.text} late` : `${gap.text} to go`}
                        </span>
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="label-cap">{owing > 0 ? 'To pay' : 'Settled'}</div>
                      <div className="mt-0.5 font-mono text-theme-sm font-semibold tabular text-gray-900 dark:text-white">
                        <Money cents={Math.max(0, owing)} />
                      </div>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </Panel>
      )}

      <Panel title={live.length > 0 ? 'Finished' : 'Your rentals'} flush>
        {past.length === 0 && live.length === 0 ? (
          <Empty
            what="No rentals on this account."
            how="Book one from an operator’s page, or claim a booking you made as a guest below."
          />
        ) : past.length === 0 ? (
          <Empty
            what="Nothing finished yet."
            how="A rental moves here once it is returned, cancelled or closed."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full tabular">
              <thead className="border-b border-gray-200 dark:border-gray-800">
                <tr className="text-left text-theme-xs font-medium text-gray-500 dark:text-gray-400">
                  <th className="px-5 py-2.5 font-normal">Reference</th>
                  <th className="px-5 py-2.5 font-normal">Machine</th>
                  <th className="px-5 py-2.5 font-normal">Shop</th>
                  <th className="px-5 py-2.5 font-normal">When</th>
                  <th className="px-5 py-2.5 font-normal">State</th>
                  <th className="px-5 py-2.5 text-right font-normal">Paid</th>
                </tr>
              </thead>
              <tbody>
                {past.map((rental) => (
                  <tr
                    key={rental.id}
                    className="border-b border-gray-100 last:border-0 dark:border-gray-800/60"
                  >
                    <td className="px-5 py-2.5 text-theme-sm">
                      <Link
                        href={`/r/${rental.reference}`}
                        className="font-mono font-medium text-brand-600 hover:underline dark:text-brand-300"
                      >
                        {rental.reference}
                      </Link>
                    </td>
                    <td className="px-5 py-2.5 text-theme-sm">
                      {rental.plate ?? rental.vehicleTypeName}
                    </td>
                    <td className="px-5 py-2.5 text-theme-xs text-gray-600 dark:text-gray-400">
                      {rental.tenantName}
                    </td>
                    <td className="px-5 py-2.5 text-theme-xs">
                      <When at={rental.startAt} mode="date" />
                    </td>
                    <td className="px-5 py-2.5">
                      <RentalStatusChip status={rental.status} />
                    </td>
                    <td className="px-5 py-2.5 text-right font-mono text-theme-xs">
                      <Money cents={rental.takenCents} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {rentals.length > 0 && <RateNote />}

      <Panel
        title="Claim a guest booking"
        note="Both the reference and the phone number you booked with — one of them alone is not enough."
      >
        <ActionForm action={claim}>
          <div className="flex flex-wrap items-end gap-3">
            <Field label="Reference">
              <input
                type="text"
                name="reference"
                required
                autoCapitalize="characters"
                spellCheck={false}
                placeholder="WFGAQR"
                className={`${inputClass} w-40 font-mono uppercase`}
              />
            </Field>
            <Field label="Phone you used">
              <input type="tel" name="phone" required className={`${inputClass} w-48`} />
            </Field>
            <Submit busy="Claiming…">Claim it</Submit>
          </div>
        </ActionForm>
      </Panel>
    </div>
  );
}
