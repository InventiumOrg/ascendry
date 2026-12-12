import { apiPrincipal, badRequest, data, handle, num, one, readBody, unauthorized } from '@/server/http';
import { returnRental } from '@/server/rentals';

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const p = await apiPrincipal();
    if (!p) return unauthorized();
    const { id } = await params;
    const body = await readBody(request);

    const result = await returnRental(p, Number(id), {
      odometerKm: num(one(body, 'odometerKm')),
      fuelPct: num(one(body, 'fuelPct')),
      chargePct: num(one(body, 'chargePct')),
      stationId: num(one(body, 'stationId')),
      damaged: one(body, 'damaged') === 'true',
      releaseCollateral: one(body, 'releaseCollateral') !== 'false',
      note: one(body, 'note'),
    });

    if (!result.ok) return badRequest(result.reason);
    return data(result);
  });
}
