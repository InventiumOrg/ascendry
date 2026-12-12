import { apiPrincipal, badRequest, data, forbidden, handle, num, one, readBody, unauthorized } from '@/server/http';
import { createVehicle, listVehicles } from '@/server/vehicles';

export async function GET(request: Request) {
  return handle(async () => {
    const p = await apiPrincipal();
    if (!p) return unauthorized();
    const url = new URL(request.url);
    return data(
      await listVehicles(p, {
        stationId: url.searchParams.get('stationId')
          ? Number(url.searchParams.get('stationId'))
          : undefined,
        typeId: url.searchParams.get('typeId')
          ? Number(url.searchParams.get('typeId'))
          : undefined,
        status: url.searchParams.get('status') ?? undefined,
        search: url.searchParams.get('search') ?? undefined,
      }),
    );
  });
}

export async function POST(request: Request) {
  return handle(async () => {
    const p = await apiPrincipal();
    if (!p) return unauthorized();

    const body = await readBody(request);
    const typeId = num(one(body, 'typeId'));
    const homeStationId = num(one(body, 'homeStationId'));
    if (!typeId || !homeStationId) {
      return badRequest('A vehicle needs a type and a home station');
    }

    const id = await createVehicle(p, {
      typeId,
      homeStationId,
      plate: one(body, 'plate'),
      vin: one(body, 'vin'),
      odometerKm: num(one(body, 'odometerKm'), 0),
      registrationExpiresAt: one(body, 'registrationExpiresAt') || null,
      insuranceExpiresAt: one(body, 'insuranceExpiresAt') || null,
      tagId: one(body, 'tagId') || null,
      note: one(body, 'note'),
    });

    if (id === null) return forbidden('Not allowed, or the station is not yours');
    return data({ id }, 201);
  });
}
