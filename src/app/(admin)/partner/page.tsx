import Link from 'next/link';
import type { Metadata } from 'next';

import { Money } from '@/components/common/Money';
import { Empty, Panel, Readout } from '@/components/common/Panel';
import { RentalStatusChip } from '@/components/common/StatusChip';
import { When } from '@/components/common/When';
import { requireScreenPrincipal } from '@/lib/data-server';
import { availabilityByType } from '@/server/availability';
import { commissionSince, listPartners } from '@/server/partners';
import { listRentals } from '@/server/rentals';
import { listStations } from '@/server/stations';
import { DAY_MS, WEEK_MS } from '@/server/shared';

import GuestBooking from './GuestBooking';

export const metadata: Metadata = {
  title: 'Partner · Ascendry',
  description: 'Availability at your linked stations, and the rentals you referred.',
};

/**
 * The partner surface: availability, a booking form, and their own referrals.
 *
 * Everything on this page is scoped by `partnerScope` inside the queries, not by
 * what this component chooses to render. A partner who called the API directly
 * would get exactly this and no more — which is the only version of this
 * guarantee worth making.
 */
export default async function PartnerPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string }>;
}) {
  const principal = await requireScreenPrincipal();
  const query = await searchParams;

  const now = new Date();
  const defaultFrom = new Date(new Date(now.getTime() + DAY_MS).setHours(9, 0, 0, 0));
  const startAt = query.from ? new Date(query.from) : defaultFrom;
  const dueAt = query.to ? new Date(query.to) : new Date(defaultFrom.getTime() + 3 * DAY_MS);
  const sane = !Number.isNaN(startAt.getTime()) && !Number.isNaN(dueAt.getTime()) && dueAt > startAt;

  const [partners, stations, referrals, availability, earned] = await Promise.all([
    listPartners(principal),
    listStations(principal),
    listRentals(principal, { limit: 100 }),
    sane ? availabilityByType(principal, { startAt, dueAt }) : Promise.resolve([]),
    commissionSince(principal, new Date(now.getTime() - 4 * WEEK_MS)),
  ]);

  // A partner membership speaks for exactly one partner in practice; an admin
  // viewing this page sees every partner, which is why this is a list.
  const mine = partners[0];
  const recent = mine ? earned.find((row) => row.partnerId === mine.id) : undefined;
  const offered = availability.filter((row) => row.available > 0);
  const live = referrals.filter((r) => ['requested', 'confirmed', 'out'].includes(r.status));

  const isoLocal = (date: Date) =>
    new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);

  if (!mine) {
    return (
      <Panel>
        <Empty
          what="You are not linked to a partner account."
          how="An admin assigns your login to a hotel or homestay under People. Until then there is nothing here for you to see."
        />
      </Panel>
    );
  }

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-title-sm font-semibold text-gray-900 dark:text-gray-100">
          {mine.name}
        </h1>
        <p className="mt-1 max-w-prose text-sm text-gray-600 dark:text-gray-400">
          You can see what is free at{' '}
          {mine.stationNames.length > 0
            ? mine.stationNames.join(', ')
            : 'no station yet'}
          , and the rentals you referred. Nothing else of the operator&rsquo;s is
          visible to you.
        </p>
      </header>

      <Panel title="Your channel">
        <div className="grid grid-cols-2 gap-6 sm:grid-cols-4">
          <Readout
            label="Commission rate"
            value={`${(mine.commissionBps / 100).toFixed(2)}%`}
            against="on rental revenue, never on deposits"
          />
          <Readout
            label="Earned, last 4 weeks"
            value={<Money cents={recent?.commissionCents ?? 0} short />}
            against={`${recent?.referrals ?? 0} referred in that window`}
          />
          <Readout
            label="Referred, all time"
            value={mine.referrals}
            against={<Money cents={mine.commissionCents} />}
          />
          <Readout
            label="Live now"
            value={live.length}
            against="requested, confirmed or out"
          />
        </div>
      </Panel>

      <Panel title="What's free" flush>
        <form className="flex flex-wrap items-end gap-3 border-b border-gray-200 px-5 py-4 dark:border-gray-800">
          <label className="block">
            <span className="label-cap">From</span>
            <input
              type="datetime-local"
              name="from"
              defaultValue={isoLocal(startAt)}
              className="mt-1.5 border border-gray-300 px-3 py-2 text-theme-sm tabular dark:border-gray-700 dark:bg-gray-900 dark:text-white"
            />
          </label>
          <label className="block">
            <span className="label-cap">Back by</span>
            <input
              type="datetime-local"
              name="to"
              defaultValue={isoLocal(dueAt)}
              className="mt-1.5 border border-gray-300 px-3 py-2 text-theme-sm tabular dark:border-gray-700 dark:bg-gray-900 dark:text-white"
            />
          </label>
          <button
            type="submit"
            className="label-cap-sm border border-gray-300 px-4 py-2.5 font-medium hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-white/5"
          >
            Check
          </button>
        </form>

        {!sane ? (
          <Empty
            what="Those dates do not work."
            how="The return has to be after the start."
          />
        ) : offered.length === 0 ? (
          <Empty
            what="Nothing free for those dates."
            how="These counts are real availability at your linked stations — an empty answer means it is genuinely all out."
          />
        ) : (
          <table className="min-w-full tabular">
            <thead className="border-b border-gray-200 dark:border-gray-800">
              <tr className="text-left text-theme-xs font-medium text-gray-500 dark:text-gray-400">
                <th className="px-5 py-2.5 font-normal">Machine</th>
                <th className="px-5 py-2.5 font-normal">Station</th>
                <th className="px-5 py-2.5 font-normal">Licence</th>
                <th className="px-5 py-2.5 text-right font-normal">Free</th>
                <th className="px-5 py-2.5 text-right font-normal">Deposit</th>
              </tr>
            </thead>
            <tbody>
              {offered.map((row) => (
                <tr
                  key={`${row.stationId}-${row.vehicleTypeId}`}
                  className="border-b border-gray-100 last:border-0 dark:border-gray-800/60"
                >
                  <td className="px-5 py-2.5 text-theme-sm font-medium text-gray-900 dark:text-white">
                    {row.vehicleTypeName}
                  </td>
                  <td className="px-5 py-2.5 text-theme-xs text-gray-600 dark:text-gray-400">
                    {row.stationName}
                  </td>
                  <td className="px-5 py-2.5 text-theme-xs text-gray-600 dark:text-gray-400">
                    {row.licenceRequired ? row.licenceClass || 'required' : 'none'}
                  </td>
                  <td className="px-5 py-2.5 text-right font-mono text-theme-xs">
                    {row.available}
                    <span className="text-gray-400"> / {row.fleet}</span>
                  </td>
                  <td className="px-5 py-2.5 text-right font-mono text-theme-xs">
                    <Money cents={row.depositCents} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>

      <div className="grid gap-5 lg:grid-cols-3">
        <Panel
          title="Your referrals"
          className="lg:col-span-2"
          note="Only rentals you placed. The operator's other trade is not visible here."
          flush
        >
          {referrals.length === 0 ? (
            <Empty
              what="You have not referred anybody yet."
              how="Book for a guest on the right, and it appears here with your commission on it."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full tabular">
                <thead className="border-b border-gray-200 dark:border-gray-800">
                  <tr className="text-left text-theme-xs font-medium text-gray-500 dark:text-gray-400">
                    <th className="px-5 py-2.5 font-normal">Reference</th>
                    <th className="px-5 py-2.5 font-normal">Guest</th>
                    <th className="px-5 py-2.5 font-normal">Machine</th>
                    <th className="px-5 py-2.5 font-normal">From</th>
                    <th className="px-5 py-2.5 font-normal">State</th>
                    <th className="px-5 py-2.5 text-right font-normal">Your cut</th>
                  </tr>
                </thead>
                <tbody>
                  {referrals.map((rental) => (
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
                      <td className="px-5 py-2.5 text-theme-sm text-gray-700 dark:text-gray-300">
                        {rental.customerName}
                      </td>
                      <td className="px-5 py-2.5 text-theme-xs text-gray-600 dark:text-gray-400">
                        {rental.plate ?? rental.vehicleTypeName}
                      </td>
                      <td className="px-5 py-2.5 text-theme-xs">
                        <When at={rental.startAt} mode="date" />
                      </td>
                      <td className="px-5 py-2.5">
                        <RentalStatusChip status={rental.status} />
                      </td>
                      <td className="px-5 py-2.5 text-right font-mono text-theme-xs">
                        {rental.status === 'returned' ? (
                          <Money
                            cents={Math.round(
                              (rental.priceCents * mine.commissionBps) / 10_000,
                            )}
                          />
                        ) : (
                          <span className="text-gray-400">on return</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        <Panel
          title="Book for a guest"
          note="Your guest pays at the station and brings their ID and licence."
        >
          <GuestBooking
            partnerId={mine.id}
            stations={stations
              .filter((station) => mine.stationIds.includes(station.id))
              .map((station) => ({ id: station.id, name: station.name }))}
            types={offered.map((row) => ({
              id: row.vehicleTypeId,
              stationId: row.stationId,
              name: row.vehicleTypeName,
              available: row.available,
            }))}
            from={isoLocal(startAt)}
            to={isoLocal(dueAt)}
          />
        </Panel>
      </div>
    </div>
  );
}
