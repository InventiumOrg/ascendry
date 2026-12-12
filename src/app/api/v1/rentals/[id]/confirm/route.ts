import { apiPrincipal, badRequest, data, handle, num, one, readBody, unauthorized } from '@/server/http';
import { confirm } from '@/server/rentals';

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const p = await apiPrincipal();
    if (!p) return unauthorized();
    const { id } = await params;
    const body = await readBody(request);

    const result = await confirm(p, Number(id), {
      vehicleId: num(one(body, 'vehicleId')),
      note: one(body, 'note'),
    });

    if (!result.ok) return badRequest(result.reason);
    return data({ id: Number(id), vehicleId: result.vehicleId });
  });
}
