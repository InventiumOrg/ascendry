import { NextResponse } from 'next/server';

import { upsertByPhone } from '@/server/customers';
import { tenantBySlug } from '@/server/principal';
import { request as requestRental } from '@/server/rentals';
import { readBody, one, num } from '@/server/http';

/**
 * Book, as a member of the public.
 *
 * The same `request()` the staff route calls, so the invariants — availability,
 * zone pricing, the quote, the event chain, the courier job — are enforced once
 * for both. Nothing a body can say grants a capability: the rental lands as
 * `requested` and a human confirms it.
 */
export async function POST(httpRequest: Request) {
  const body = await readBody(httpRequest);

  const slug = one(body, 'operator');
  if (!slug) return NextResponse.json({ error: 'operator is required' }, { status: 400 });

  const tenant = await tenantBySlug(slug);
  if (!tenant) return NextResponse.json({ error: 'No such operator' }, { status: 404 });

  const name = one(body, 'name')?.trim();
  const phone = one(body, 'phone')?.trim();
  const stationId = num(one(body, 'stationId'));
  const vehicleTypeId = num(one(body, 'vehicleTypeId'));
  const startAt = new Date(one(body, 'startAt') ?? '');
  const dueAt = new Date(one(body, 'dueAt') ?? '');

  if (!name || !phone) {
    return NextResponse.json(
      { error: 'A booking needs a name and a phone number' },
      { status: 400 },
    );
  }
  if (!stationId || !vehicleTypeId) {
    return NextResponse.json({ error: 'Choose a station and a machine' }, { status: 400 });
  }
  if (Number.isNaN(startAt.getTime()) || Number.isNaN(dueAt.getTime())) {
    return NextResponse.json({ error: 'Choose when you want it' }, { status: 400 });
  }

  const customerId = await upsertByPhone(tenant.id, {
    name,
    phone,
    email: one(body, 'email'),
    country: one(body, 'country'),
  });

  const address = one(body, 'address');
  const result = await requestRental({
    tenantId: tenant.id,
    customerId,
    stationId,
    vehicleTypeId,
    flow: one(body, 'flow') === 'online' ? 'online' : 'traditional',
    pickup: one(body, 'pickup') === 'delivery' ? 'delivery' : 'station',
    dropoff: one(body, 'dropoff') === 'collection' ? 'collection' : 'station',
    startAt,
    dueAt,
    address: address
      ? {
          address,
          ward: one(body, 'ward'),
          district: one(body, 'district'),
          city: one(body, 'city'),
          // Carried through because the zones that decide a delivery fee are
          // usually radii, and a radius cannot be tested against a street name.
          // Without these a caller can only ever match a ward-list zone, which
          // means a delivery to the end of the road reads as out of range.
          latitude: num(one(body, 'latitude')) ?? null,
          longitude: num(one(body, 'longitude')) ?? null,
        }
      : undefined,
    note: one(body, 'note'),
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.reason }, { status: 400 });
  }

  return NextResponse.json(
    {
      data: {
        reference: result.reference,
        // The link that is the whole of a guest's access to their booking.
        link: `/r/${result.reference}`,
        quote: result.quote,
        deliveryFeeCents: result.deliveryFeeCents,
      },
    },
    { status: 201 },
  );
}
