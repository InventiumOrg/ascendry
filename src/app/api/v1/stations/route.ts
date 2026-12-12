import { apiPrincipal, badRequest, data, forbidden, handle, num, one, readBody, unauthorized } from '@/server/http';
import { createStation, listStations } from '@/server/stations';

export async function GET() {
  return handle(async () => {
    const p = await apiPrincipal();
    if (!p) return unauthorized();
    return data(await listStations(p));
  });
}

export async function POST(request: Request) {
  return handle(async () => {
    const p = await apiPrincipal();
    if (!p) return unauthorized();

    const body = await readBody(request);
    const name = one(body, 'name')?.trim();
    if (!name) return badRequest('A station needs a name');

    const id = await createStation(p, {
      name,
      address: one(body, 'address'),
      ward: one(body, 'ward'),
      district: one(body, 'district'),
      city: one(body, 'city'),
      country: one(body, 'country'),
      latitude: num(one(body, 'latitude')) ?? null,
      longitude: num(one(body, 'longitude')) ?? null,
      capacity: num(one(body, 'capacity'), 0),
      opensAt: one(body, 'opensAt'),
      closesAt: one(body, 'closesAt'),
      phone: one(body, 'phone'),
    });

    // `null` from the domain layer means the role was refused, not that the
    // insert failed: the check lives there so every caller inherits it.
    if (id === null) return forbidden();
    return data({ id }, 201);
  });
}
