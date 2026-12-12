import { apiPrincipal, data, forbidden, handle, notFound, num, one, readBody, unauthorized } from '@/server/http';
import { getVehicle, retireVehicle, updateVehicle } from '@/server/vehicles';

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const p = await apiPrincipal();
    if (!p) return unauthorized();
    const { id } = await params;
    const vehicle = await getVehicle(p, Number(id));
    if (!vehicle) return notFound('Vehicle');
    return data(vehicle);
  });
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const p = await apiPrincipal();
    if (!p) return unauthorized();
    const { id } = await params;
    const body = await readBody(request);

    const ok = await updateVehicle(p, Number(id), {
      typeId: num(one(body, 'typeId')),
      homeStationId: num(one(body, 'homeStationId')),
      plate: one(body, 'plate'),
      vin: one(body, 'vin'),
      odometerKm: num(one(body, 'odometerKm')),
      registrationExpiresAt: one(body, 'registrationExpiresAt'),
      insuranceExpiresAt: one(body, 'insuranceExpiresAt'),
      tagId: one(body, 'tagId'),
      note: one(body, 'note'),
    });

    if (!ok) return forbidden('Not allowed, or no such vehicle');
    return data({ id: Number(id) });
  });
}

/**
 * Retire, never delete.
 *
 * The machine's rentals, positions and maintenance happened; a cascade would
 * quietly rewrite last quarter's revenue.
 */
export async function DELETE(_: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const p = await apiPrincipal();
    if (!p) return unauthorized();
    const { id } = await params;
    const ok = await retireVehicle(p, Number(id));
    if (!ok) return forbidden('Not allowed, or it is out with a customer');
    return data({ id: Number(id), status: 'retired' });
  });
}
