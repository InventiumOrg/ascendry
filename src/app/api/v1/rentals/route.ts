import { apiPrincipal, badRequest, data, handle, num, one, readBody, unauthorized } from '@/server/http';
import { upsertByPhone } from '@/server/customers';
import { listRentals, request as requestRental, type RentalStatus } from '@/server/rentals';

export async function GET(request: Request) {
  return handle(async () => {
    const p = await apiPrincipal();
    if (!p) return unauthorized();
    const url = new URL(request.url);
    const status = url.searchParams.getAll('status') as RentalStatus[];

    return data(
      await listRentals(p, {
        status: status.length > 0 ? status : undefined,
        stationId: url.searchParams.get('stationId')
          ? Number(url.searchParams.get('stationId'))
          : undefined,
        overdue: url.searchParams.get('overdue') === '1',
        search: url.searchParams.get('search') ?? undefined,
      }),
    );
  });
}

/**
 * Book, as staff.
 *
 * The public flow posts to `/api/v1/public/rentals` instead, which has no
 * session. Both land in `request()`, so the invariants are enforced once.
 */
export async function POST(httpRequest: Request) {
  return handle(async () => {
    const p = await apiPrincipal();
    if (!p) return unauthorized();

    const body = await readBody(httpRequest);
    const stationId = num(one(body, 'stationId'));
    const vehicleTypeId = num(one(body, 'vehicleTypeId'));
    const startAt = new Date(one(body, 'startAt') ?? '');
    const dueAt = new Date(one(body, 'dueAt') ?? '');
    const flow = one(body, 'flow') === 'online' ? 'online' : 'traditional';
    const name = one(body, 'customerName')?.trim();

    if (!stationId || !vehicleTypeId || !name) {
      return badRequest('A rental needs a station, a type and a customer');
    }
    if (Number.isNaN(startAt.getTime()) || Number.isNaN(dueAt.getTime())) {
      return badRequest('startAt and dueAt must be timestamps');
    }

    const customerId =
      num(one(body, 'customerId')) ??
      (await upsertByPhone(p.tenantId, {
        name,
        phone: one(body, 'customerPhone'),
        email: one(body, 'customerEmail'),
        country: one(body, 'customerCountry'),
      }));

    const result = await requestRental({
      tenantId: p.tenantId,
      customerId,
      stationId,
      vehicleTypeId,
      flow,
      pickup: one(body, 'pickup') === 'delivery' ? 'delivery' : 'station',
      dropoff: one(body, 'dropoff') === 'collection' ? 'collection' : 'station',
      startAt,
      dueAt,
      address: one(body, 'address')
        ? {
            address: one(body, 'address')!,
            ward: one(body, 'ward'),
            district: one(body, 'district'),
            city: one(body, 'city'),
          }
        : undefined,
      partnerId: num(one(body, 'partnerId')) ?? null,
      createdByUserId: p.userId,
      note: one(body, 'note'),
    });

    if (!result.ok) return badRequest(result.reason);
    return data(
      { id: result.rentalId, reference: result.reference, quote: result.quote },
      201,
    );
  });
}
