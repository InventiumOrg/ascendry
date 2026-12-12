import { apiPrincipal, badRequest, data, forbidden, handle, num, one, readBody, unauthorized } from '@/server/http';
import { listMaintenance, openMaintenance } from '@/server/vehicles';

export async function GET(request: Request) {
  return handle(async () => {
    const p = await apiPrincipal();
    if (!p) return unauthorized();
    const url = new URL(request.url);
    return data(await listMaintenance(p, { open: url.searchParams.get('open') === '1' }));
  });
}

export async function POST(request: Request) {
  return handle(async () => {
    const p = await apiPrincipal();
    if (!p) return unauthorized();

    const body = await readBody(request);
    const vehicleId = num(one(body, 'vehicleId'));
    if (!vehicleId) return badRequest('A maintenance job needs a vehicle');

    const dueAtRaw = one(body, 'dueAt');
    const dueAt = dueAtRaw ? new Date(dueAtRaw) : null;
    if (dueAt && Number.isNaN(dueAt.getTime())) return badRequest('dueAt must be a timestamp');

    const id = await openMaintenance(p, {
      vehicleId,
      kind: one(body, 'kind'),
      reason: one(body, 'reason'),
      dueAt,
      dueOdometerKm: num(one(body, 'dueOdometerKm')) ?? null,
      startNow: one(body, 'startNow') !== 'false',
    });

    // Refused when the machine is promised to somebody: the rental has to be
    // dealt with before it can come off the road.
    if (id === null) return forbidden('Not allowed, or the machine is promised to a customer');
    return data({ id }, 201);
  });
}
