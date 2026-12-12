import { apiPrincipal, badRequest, data, handle, unauthorized } from '@/server/http';
import { availabilityByType, whyUnavailable } from '@/server/availability';

/**
 * What is free between two instants.
 *
 * `why=1` with a station and a type returns the reasons each machine is not on
 * offer. The counter needs that: "four booked, one on a ramp, one at 11%" is an
 * answer somebody can act on, where "0 available" is not.
 */
export async function GET(request: Request) {
  return handle(async () => {
    const p = await apiPrincipal();
    if (!p) return unauthorized();

    const url = new URL(request.url);
    const startAt = new Date(url.searchParams.get('from') ?? '');
    const dueAt = new Date(url.searchParams.get('to') ?? '');
    if (Number.isNaN(startAt.getTime()) || Number.isNaN(dueAt.getTime())) {
      return badRequest('from and to must be timestamps');
    }
    if (dueAt <= startAt) return badRequest('to must be after from');

    const stationId = url.searchParams.get('stationId');
    const typeId = url.searchParams.get('vehicleTypeId');

    if (url.searchParams.get('why') && stationId && typeId) {
      return data(
        await whyUnavailable(p, { startAt, dueAt }, {
          stationId: Number(stationId),
          vehicleTypeId: Number(typeId),
        }),
      );
    }

    return data(
      await availabilityByType(p, { startAt, dueAt }, {
        stationId: stationId ? Number(stationId) : undefined,
        vehicleTypeId: typeId ? Number(typeId) : undefined,
      }),
    );
  });
}
