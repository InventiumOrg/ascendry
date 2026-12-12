import { apiPrincipal, data, forbidden, handle, num, one, readBody, unauthorized } from '@/server/http';
import { closeMaintenance } from '@/server/vehicles';

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const p = await apiPrincipal();
    if (!p) return unauthorized();
    const { id } = await params;
    const body = await readBody(request);

    const ok = await closeMaintenance(p, Number(id), {
      costCents: num(one(body, 'costCents')),
      note: one(body, 'note'),
    });

    if (!ok) return forbidden('Not allowed, or no such job');
    return data({ id: Number(id) });
  });
}
