import { apiPrincipal, badRequest, data, forbidden, handle, many, num, one, readBody, unauthorized } from '@/server/http';
import { createPartner, listPartners } from '@/server/partners';

export async function GET() {
  return handle(async () => {
    const p = await apiPrincipal();
    if (!p) return unauthorized();
    return data(await listPartners(p));
  });
}

export async function POST(request: Request) {
  return handle(async () => {
    const p = await apiPrincipal();
    if (!p) return unauthorized();

    const body = await readBody(request);
    const name = one(body, 'name')?.trim();
    if (!name) return badRequest('A partner needs a name');

    const id = await createPartner(p, {
      name,
      kind: one(body, 'kind'),
      contactName: one(body, 'contactName'),
      phone: one(body, 'phone'),
      email: one(body, 'email'),
      address: one(body, 'address'),
      commissionBps: num(one(body, 'commissionBps'), 0),
      stationIds: many(body, 'stationIds').map(Number).filter(Number.isFinite),
    });

    if (id === null) return forbidden();
    return data({ id }, 201);
  });
}
