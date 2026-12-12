import { apiPrincipal, badRequest, data, handle, many, num, one, readBody, unauthorized } from '@/server/http';
import { handOut } from '@/server/rentals';

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const p = await apiPrincipal();
    if (!p) return unauthorized();
    const { id } = await params;
    const body = await readBody(request);

    const collateral = many(body, 'collateral').filter((kind) =>
      ['national_id', 'driver_licence', 'passport'].includes(kind),
    ) as ('national_id' | 'driver_licence' | 'passport')[];

    const result = await handOut(p, Number(id), {
      odometerKm: num(one(body, 'odometerKm')),
      fuelPct: num(one(body, 'fuelPct')),
      chargePct: num(one(body, 'chargePct')),
      collateral,
      note: one(body, 'note'),
    });

    if (!result.ok) return badRequest(result.reason);
    return data({ id: Number(id), status: 'out' });
  });
}
