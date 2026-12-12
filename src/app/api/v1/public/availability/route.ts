import { NextResponse } from 'next/server';

import { availabilityByType } from '@/server/availability';
import { tenantBySlug } from '@/server/principal';
import { quote } from '@/server/pricing';
import { storefrontPrincipal } from '@/server/rentals';
import { listStations } from '@/server/stations';

/**
 * What a storefront can offer, for a member of the public.
 *
 * No session: the caller is a tourist with a phone. It reads through the
 * storefront principal, which has tenant-wide read scope and fails every
 * capability check, so this endpoint cannot be turned into a write by any
 * parameter.
 *
 * It answers in counts and prices only. No plates, no machine ids, no
 * customers — there is nothing here worth scraping.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const slug = url.searchParams.get('operator');
  if (!slug) {
    return NextResponse.json({ error: 'operator is required' }, { status: 400 });
  }

  const tenant = await tenantBySlug(slug);
  if (!tenant) return NextResponse.json({ error: 'No such operator' }, { status: 404 });

  const startAt = new Date(url.searchParams.get('from') ?? '');
  const dueAt = new Date(url.searchParams.get('to') ?? '');
  if (Number.isNaN(startAt.getTime()) || Number.isNaN(dueAt.getTime()) || dueAt <= startAt) {
    return NextResponse.json({ error: 'from and to must be a valid window' }, { status: 400 });
  }

  const p = storefrontPrincipal(tenant.id);
  const [stations, availability] = await Promise.all([
    listStations(p),
    availabilityByType(p, { startAt, dueAt }),
  ]);

  const offers = await Promise.all(
    availability
      .filter((a) => a.available > 0)
      .map(async (a) => {
        const priced = await quote(tenant.id, a.vehicleTypeId, a.stationId, startAt, dueAt);
        return {
          stationId: a.stationId,
          stationName: a.stationName,
          vehicleTypeId: a.vehicleTypeId,
          vehicleTypeName: a.vehicleTypeName,
          class: a.class,
          power: a.power,
          licenceRequired: a.licenceRequired,
          licenceClass: a.licenceClass,
          available: a.available,
          depositCents: a.depositCents,
          priceCents: priced.ok ? priced.priceCents : null,
          lines: priced.ok ? priced.lines : [],
          hours: priced.ok ? priced.hours : null,
        };
      }),
  );

  return NextResponse.json({
    data: {
      operator: { name: tenant.name, slug: tenant.slug },
      stations: stations.map((s) => ({
        id: s.id,
        name: s.name,
        district: s.district,
        city: s.city,
        opensAt: s.opensAt,
        closesAt: s.closesAt,
      })),
      // Only what is actually priced: an offer with no rate plan behind it is
      // not an offer, and showing it with a blank price invites a phone call.
      offers: offers.filter((o) => o.priceCents !== null),
    },
  });
}
