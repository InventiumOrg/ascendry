import { apiPrincipal, badRequest, data, forbidden, handle, num, one, readBody, unauthorized } from '@/server/http';
import { createVehicleType, listVehicleTypes } from '@/server/vehicles';

export async function GET() {
  return handle(async () => {
    const p = await apiPrincipal();
    if (!p) return unauthorized();
    return data(await listVehicleTypes(p));
  });
}

export async function POST(request: Request) {
  return handle(async () => {
    const p = await apiPrincipal();
    if (!p) return unauthorized();

    const body = await readBody(request);
    const name = one(body, 'name')?.trim();
    const klass = one(body, 'class');
    const power = one(body, 'power');
    if (!name || !klass || !power) {
      return badRequest('A type needs a name, a class and a power source');
    }
    if (!['motorbike', 'escooter', 'ebike'].includes(klass)) {
      return badRequest(`"${klass}" is not a vehicle class`);
    }
    if (!['petrol', 'electric'].includes(power)) {
      return badRequest(`"${power}" is not a power source`);
    }

    const id = await createVehicleType(p, {
      name,
      class: klass,
      power,
      licenceRequired: one(body, 'licenceRequired') !== 'false',
      licenceClass: one(body, 'licenceClass'),
      engineCc: num(one(body, 'engineCc')) ?? null,
      depositCents: num(one(body, 'depositCents'), 0),
      helmetCount: num(one(body, 'helmetCount'), 1),
      minChargePct: num(one(body, 'minChargePct')),
    });

    if (id === null) return forbidden();
    return data({ id }, 201);
  });
}
