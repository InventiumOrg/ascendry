import { apiPrincipal, data, forbidden, handle, nullableNum, num, one, notFound, readBody, unauthorized } from '@/server/http';
import { getStation, updateStation } from '@/server/stations';

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const p = await apiPrincipal();
    if (!p) return unauthorized();
    const { id } = await params;
    const station = await getStation(p, Number(id));
    if (!station) return notFound('Station');
    return data(station);
  });
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const p = await apiPrincipal();
    if (!p) return unauthorized();
    const { id } = await params;
    const body = await readBody(request);

    const ok = await updateStation(p, Number(id), {
      name: one(body, 'name'),
      address: one(body, 'address'),
      ward: one(body, 'ward'),
      district: one(body, 'district'),
      city: one(body, 'city'),
      country: one(body, 'country'),
      // Nullable, so clearing a coordinate is possible: `num` would collapse
      // "sent empty" and "absent" into the same answer.
      latitude: nullableNum(body, 'latitude'),
      longitude: nullableNum(body, 'longitude'),
      capacity: num(one(body, 'capacity')),
      opensAt: one(body, 'opensAt'),
      closesAt: one(body, 'closesAt'),
      phone: one(body, 'phone'),
    });

    if (!ok) return forbidden('Not allowed, or no such station');
    return data({ id: Number(id) });
  });
}
