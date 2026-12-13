import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';

import { Money } from '@/components/common/Money';
import { Empty, Panel } from '@/components/common/Panel';
import RateNote from '@/components/common/RateNote';
import { availabilityByType } from '@/server/availability';
import { quote } from '@/server/pricing';
import { tenantBySlug } from '@/server/principal';
import { storefrontPrincipal } from '@/server/rentals';
import { getStation, listZones } from '@/server/stations';
import { DAY_MS } from '@/server/shared';

import StorefrontChrome from '../StorefrontChrome';
import BookingForm from './BookingForm';

export const metadata: Metadata = { title: 'Book · Ascendry' };

/**
 * The booking form, with a real quote in it.
 *
 * The price is computed here rather than left to "we'll tell you later",
 * because a customer deciding between three days and a week needs the
 * arithmetic in front of them — and the rate card is built to give a week's
 * price for six days when that comes to less.
 */
export default async function BookPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ station?: string; type?: string; from?: string; to?: string }>;
}) {
  const { slug } = await params;
  const query = await searchParams;

  const tenant = await tenantBySlug(slug);
  if (!tenant) notFound();

  const principal = storefrontPrincipal(tenant.id);
  const stationId = Number(query.station);
  if (!Number.isFinite(stationId)) {
    return (
      <StorefrontChrome tenantName={tenant.name} slug={slug}>
        <Panel>
          <Empty
            what="No station chosen."
            how="Pick what you want from the list of what is free, and this form arrives filled in."
          />
          <div className="mt-4 text-center">
            <Link
              href={`/s/${slug}`}
              className="label-cap-sm text-brand-600 hover:underline dark:text-brand-300"
            >
              See what&rsquo;s free
            </Link>
          </div>
        </Panel>
      </StorefrontChrome>
    );
  }

  const now = new Date();
  const defaultFrom = new Date(new Date(now.getTime() + DAY_MS).setHours(9, 0, 0, 0));
  const startAt = query.from ? new Date(query.from) : defaultFrom;
  const dueAt = query.to ? new Date(query.to) : new Date(defaultFrom.getTime() + 3 * DAY_MS);
  const sane = !Number.isNaN(startAt.getTime()) && !Number.isNaN(dueAt.getTime()) && dueAt > startAt;

  const typeId = Number(query.type);
  const [station, zones, availability] = await Promise.all([
    getStation(principal, stationId),
    listZones(principal, stationId),
    sane
      ? availabilityByType(principal, { startAt, dueAt }, { stationId })
      : Promise.resolve([]),
  ]);

  if (!station) notFound();

  const priced =
    sane && Number.isFinite(typeId)
      ? await quote(tenant.id, typeId, stationId, startAt, dueAt)
      : null;

  const types = availability
    .filter((row) => row.available > 0)
    .map((row) => ({
      id: row.vehicleTypeId,
      name: row.vehicleTypeName,
      licenceRequired: row.licenceRequired,
      licenceClass: row.licenceClass,
      depositCents: row.depositCents,
      power: row.power,
      available: row.available,
    }));

  const isoLocal = (date: Date) =>
    new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
      .toISOString()
      .slice(0, 16);

  return (
    <StorefrontChrome tenantName={tenant.name} slug={slug}>
      <div className="mx-auto max-w-2xl space-y-5">
        <header>
          <nav className="label-cap">
            <Link href={`/s/${slug}`} className="hover:underline">
              What&rsquo;s free
            </Link>
          </nav>
          <h1 className="mt-1 text-title-sm font-semibold text-gray-900 dark:text-gray-100">
            Book at {station.name}
          </h1>
          <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
            {[station.address, station.ward, station.district, station.city]
              .filter(Boolean)
              .join(', ')}{' '}
            · open {station.opensAt}–{station.closesAt}
          </p>
        </header>

        <Panel>
          {types.length === 0 ? (
            <Empty
              what="Nothing free at this station for those dates."
              how="Go back and try another date or another station — these counts are real availability, not a catalogue."
            />
          ) : (
            <BookingForm
              slug={slug}
              stationId={station.id}
              stationName={station.name}
              zones={zones}
              types={types}
              defaultTypeId={Number.isFinite(typeId) ? typeId : undefined}
              from={isoLocal(startAt)}
              to={isoLocal(dueAt)}
              quoted={
                priced?.ok
                  ? { priceCents: priced.priceCents, depositCents: priced.depositCents }
                  : null
              }
            />
          )}
        </Panel>

        <RateNote />

        {priced?.ok && (
          <Panel title="How that price is built" note="The cheapest way the rate card can express your window.">
            <ul className="space-y-1.5">
              {priced.lines.map((line, index) => (
                <li
                  key={index}
                  className="flex items-baseline justify-between font-mono text-[12px] text-gray-700 tabular dark:text-gray-300"
                >
                  <span>
                    {line.count} × {line.unit}
                    {line.count === 1 ? '' : 's'}
                  </span>
                  <span>
                    <Money cents={line.eachCents} /> each ·{' '}
                    <Money cents={line.eachCents * line.count} />
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-theme-xs text-gray-500 dark:text-gray-400">
              {priced.hours} hours booked. If a longer bracket came to less, that
              is the one you have been given.
            </p>
          </Panel>
        )}

        {priced && !priced.ok && (
          <Panel>
            <Empty
              what="That machine is not priced for this window."
              how={
                priced.reason === 'no-plan'
                  ? 'Nobody has set a rate for it at this station yet. Ring the station instead.'
                  : 'The rate card has no bracket covering a rental this long. Try a different length.'
              }
            />
          </Panel>
        )}
      </div>
    </StorefrontChrome>
  );
}
