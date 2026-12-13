import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';

import { Money } from '@/components/common/Money';
import { Empty, Panel } from '@/components/common/Panel';
import RateNote from '@/components/common/RateNote';
import { When } from '@/components/common/When';
import { availabilityByType } from '@/server/availability';
import { quote } from '@/server/pricing';
import { tenantBySlug } from '@/server/principal';
import { storefrontPrincipal } from '@/server/rentals';
import { listStations } from '@/server/stations';
import { DAY_MS, HOUR_MS } from '@/server/shared';

import StorefrontChrome from './StorefrontChrome';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const tenant = await tenantBySlug(slug);
  return {
    title: tenant ? `Rent a scooter · ${tenant.name}` : 'Not found',
    description: tenant
      ? `Check what ${tenant.name} has free, and book it for collection at a station or delivery to you.`
      : undefined,
  };
}

/**
 * The public shop window for one operator.
 *
 * Counts here are **real availability**, not stock on hand: a machine already
 * promised to somebody else for these dates is not offered, which is the whole
 * reason this screen asks for the dates before it shows anything. Showing the
 * fleet and letting the counter discover the clash later is how a customer gets
 * turned away at a door they were invited to.
 */
export default async function StorefrontPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ from?: string; to?: string; station?: string }>;
}) {
  const { slug } = await params;
  const query = await searchParams;

  const tenant = await tenantBySlug(slug);
  if (!tenant) notFound();

  const principal = storefrontPrincipal(tenant.id);

  // Tomorrow morning for three days, when nothing is asked for: a date picker
  // opened on an empty window shows nothing and teaches nobody anything.
  const now = new Date();
  const defaultFrom = new Date(
    new Date(now.getTime() + DAY_MS).setHours(9, 0, 0, 0),
  );
  const startAt = query.from ? new Date(query.from) : defaultFrom;
  const dueAt = query.to
    ? new Date(query.to)
    : new Date(defaultFrom.getTime() + 3 * DAY_MS);

  const sane =
    !Number.isNaN(startAt.getTime()) &&
    !Number.isNaN(dueAt.getTime()) &&
    dueAt > startAt;

  const [stations, availability] = await Promise.all([
    listStations(principal),
    sane
      ? availabilityByType(
          principal,
          { startAt, dueAt },
          { stationId: query.station ? Number(query.station) : undefined },
        )
      : Promise.resolve([]),
  ]);

  const hours = Math.ceil((dueAt.getTime() - startAt.getTime()) / HOUR_MS);
  const days = Math.max(1, Math.round(hours / 24));

  // Price every offer here, not on the booking page. A renter deciding between
  // this shop and the one next door is deciding on price, and making them
  // commit to a booking form to learn it is the storefront failing at its one
  // job. An offer the rate card cannot price is not shown at all, because a
  // blank price invites a phone call.
  const priced = await Promise.all(
    availability
      .filter((row) => row.available > 0)
      .map(async (row) => ({
        ...row,
        quote: await quote(tenant.id, row.vehicleTypeId, row.stationId, startAt, dueAt),
      })),
  );
  const offered = priced.filter((row) => row.quote.ok);

  /**
   * One card per machine type, not per type × station.
   *
   * With no station chosen, the availability query answers per station, so
   * three stations carrying the same scooter produced three near-identical
   * cards and a page metres long on a phone. A renter is choosing a machine
   * first and a counter second, so the type leads and the stations that have
   * one sit inside it, cheapest first. The counts stay per station, because
   * "two free" at a station you cannot reach is not two free.
   */
  const byType = new Map<number, { lead: (typeof offered)[number]; at: typeof offered }>();
  for (const row of offered) {
    const found = byType.get(row.vehicleTypeId);
    if (!found) {
      byType.set(row.vehicleTypeId, { lead: row, at: [row] });
      continue;
    }
    found.at.push(row);
    // The cheapest station for this machine leads the card.
    if (row.quote.ok && found.lead.quote.ok && row.quote.priceCents < found.lead.quote.priceCents) {
      found.lead = row;
    }
  }
  const types = [...byType.values()].sort((a, b) =>
    a.lead.quote.ok && b.lead.quote.ok ? a.lead.quote.priceCents - b.lead.quote.priceCents : 0,
  );

  const isoLocal = (date: Date) =>
    new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
      .toISOString()
      .slice(0, 16);

  return (
    <StorefrontChrome tenantName={tenant.name} slug={slug}>
      <div className="space-y-5">
        <header>
          <h1 className="text-title-sm font-semibold text-gray-900 dark:text-gray-100">
            What&rsquo;s free
          </h1>
          <p className="mt-1 max-w-prose text-sm text-gray-600 dark:text-gray-400">
            Every count below is machines actually free for the dates you asked
            for — anything already promised to somebody else is not offered, so
            nobody is turned away at the counter.
          </p>
        </header>

        <Panel title="When do you want it?" flush>
          <form className="flex flex-wrap items-end gap-3 p-5" method="get">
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
            <label className="block">
              <span className="label-cap">Station</span>
              <select
                name="station"
                defaultValue={query.station ?? ''}
                className="mt-1.5 border border-gray-300 px-3 py-2 text-theme-sm dark:border-gray-700 dark:bg-gray-900 dark:text-white"
              >
                <option value="">Any station</option>
                {stations.map((station) => (
                  <option key={station.id} value={station.id}>
                    {station.name}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="submit"
              className="btn-label bg-brand-500 px-5 py-2.5 text-white hover:bg-brand-600"
            >
              Check
            </button>
          </form>
          {sane && (
            <p className="border-t border-gray-200 px-5 py-3 font-mono text-[11px] text-gray-600 tabular dark:border-gray-800 dark:text-gray-400">
              <When at={startAt} /> → <When at={dueAt} /> · {hours} h ·{' '}
              {days} {days === 1 ? 'day' : 'days'}
            </p>
          )}
        </Panel>

        {!sane ? (
          <Panel>
            <Empty
              what="Those dates do not work."
              how="The return has to be after the start. Pick again and we will show you what is free."
            />
          </Panel>
        ) : offered.length === 0 ? (
          <Panel>
            <Empty
              what="Nothing free for those dates."
              how="Try a shorter window, a different day, or another station — the counts here are real, so an empty answer means it really is all out."
            />
          </Panel>
        ) : (
          <>
          <RateNote className="-mt-2" />
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {types.map(({ lead: row, at }) => (
              <Panel
                key={row.vehicleTypeId}
                title={row.vehicleTypeName}
                // "ebike, electric" and "electric scooter, electric" said it
                // twice. The power is only worth printing when the class does
                // not already carry it — which is to say, for a motorbike.
                note={
                  row.class === 'motorbike'
                    ? `motorbike, ${row.power}`
                    : row.class === 'escooter'
                      ? 'electric scooter'
                      : 'e-bike'
                }
              >
                <div className="flex items-baseline justify-between gap-3">
                  <div>
                    <div className="label-cap">
                      {at.length > 1 &&
                      at.some((o) => o.quote.ok && row.quote.ok && o.quote.priceCents !== row.quote.priceCents)
                        ? 'From, for '
                        : 'Your '}
                      {days === 1 ? 'day' : `${days} days`}
                    </div>
                    <div className="mt-1 text-title-sm font-bold tabular text-gray-900 dark:text-white">
                      {row.quote.ok && <Money cents={row.quote.priceCents} />}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="label-cap">Free for your dates</div>
                    <div className="mt-1 font-mono text-theme-sm tabular text-gray-900 dark:text-white">
                      {at.reduce((sum, s) => sum + s.available, 0)}
                      <span className="ml-1 font-normal text-gray-500 dark:text-gray-400">
                        of {at.reduce((sum, s) => sum + s.fleet, 0)}
                      </span>
                    </div>
                  </div>
                </div>


                {/* How that total is built. A single figure is a number to
                    haggle with; the lines are what make it a rate card. */}
                {row.quote.ok && (
                  <ul className="mt-2 space-y-0.5">
                    {row.quote.lines.map((line, index) => (
                      <li
                        key={index}
                        className="flex items-baseline justify-between font-mono text-[11px] tabular text-gray-600 dark:text-gray-400"
                      >
                        <span>
                          {line.count} × {line.unit}
                          {line.count === 1 ? '' : 's'}
                        </span>
                        {/* "each" visible, not sr-only: a figure beside
                            "3 × days" reads as the total unless it says
                            otherwise, and a renter who reads $4 as the whole
                            price finds out at the counter. */}
                        <span>
                          <Money cents={line.eachCents} /> each
                        </span>
                      </li>
                    ))}
                    <li className="flex items-baseline justify-between border-t border-gray-200 pt-1 font-mono text-[11px] tabular text-gray-600 dark:border-gray-800 dark:text-gray-400">
                      <span>deposit, returned to you</span>
                      <Money cents={row.depositCents} />
                    </li>
                  </ul>
                )}

                {/* Which counters have one. A total across the city is no use
                    to somebody standing in one district. */}
                {/* Every counter that has one, and each is its own way in.
                    Grouping by machine type is right for a renter choosing a
                    machine, but it must not quietly decide which station they
                    collect from: a row that shows "3 free at Thảo Điền" and
                    books them into Bến Thành is worse than not offering it. */}
                <ul className="mt-3 border-t border-gray-200 dark:border-gray-800">
                  {at.map((here) => (
                    <li key={here.stationId}>
                      <Link
                        href={{
                          pathname: `/s/${slug}/book`,
                          query: {
                            station: here.stationId,
                            type: here.vehicleTypeId,
                            from: isoLocal(startAt),
                            to: isoLocal(dueAt),
                          },
                        }}
                        // min-h-11 is 44px: the row is the only way to book
                        // this counter, and it is tapped one-handed, outdoors,
                        // in sun. A link that is merely big enough to read is
                        // not big enough to hit.
                        className="-mx-2 flex min-h-11 items-center justify-between gap-2 px-2 py-3 text-theme-xs hover:bg-gray-50 dark:hover:bg-white/5"
                      >
                        <span className="truncate text-gray-800 dark:text-gray-200">
                          {here.stationName}
                        </span>
                        <span className="shrink-0 font-mono tabular text-gray-600 dark:text-gray-400">
                          {here.available} free
                          {here.quote.ok && at.length > 1 && (
                            <>
                              {' · '}
                              <Money cents={here.quote.priceCents} />
                            </>
                          )}
                          <span aria-hidden className="ml-2 text-gray-400">
                            ›
                          </span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>

                <p className="mt-3 text-theme-xs text-gray-600 dark:text-gray-400">
                  {row.licenceRequired ? (
                    <>
                      You need a licence{' '}
                      {row.licenceClass && (
                        <span className="font-mono text-[11px] tracking-wide text-gray-800 dark:text-gray-200">
                          class {row.licenceClass}
                        </span>
                      )}{' '}
                      to ride this.
                    </>
                  ) : (
                    'No licence needed for this one.'
                  )}
                </p>

                {/* One counter, one button. With several, the rows above are
                    the buttons — a primary action here would have to pick a
                    station on the renter's behalf, which is the thing that
                    went wrong. */}
                {at.length === 1 ? (
                  <Link
                    href={{
                      pathname: `/s/${slug}/book`,
                      query: {
                        station: row.stationId,
                        type: row.vehicleTypeId,
                        from: isoLocal(startAt),
                        to: isoLocal(dueAt),
                      },
                    }}
                    className="btn-label mt-4 flex w-full items-center justify-center bg-brand-500 px-4 py-2.5 text-white hover:bg-brand-600"
                  >
                    Book at {row.stationName}
                  </Link>
                ) : (
                  <p className="mt-3 text-theme-xs text-gray-500 dark:text-gray-400">
                    Pick the counter you want to collect from.
                  </p>
                )}
              </Panel>
            ))}
          </div>
          </>
        )}

        {availability.length > offered.length && (
          <Panel title="All out for these dates">
            <ul className="space-y-1.5">
              {availability
                .filter((row) => row.available === 0)
                .map((row) => (
                  <li
                    key={`${row.stationId}-${row.vehicleTypeId}`}
                    className="flex items-baseline justify-between text-theme-sm text-gray-600 dark:text-gray-400"
                  >
                    <span>
                      {row.vehicleTypeName}
                      <span className="ml-2 text-theme-xs">{row.stationName}</span>
                    </span>
                    <span className="font-mono text-[11px] tabular">
                      0 of {row.fleet} free
                    </span>
                  </li>
                ))}
            </ul>
            <p className="mt-3 text-theme-xs text-gray-500 dark:text-gray-400">
              These exist but are all promised for your window. They are listed so
              you know they are worth asking about on another date.
            </p>
          </Panel>
        )}
      </div>
    </StorefrontChrome>
  );
}
