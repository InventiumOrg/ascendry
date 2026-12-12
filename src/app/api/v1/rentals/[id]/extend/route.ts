import { apiPrincipal, badRequest, data, handle, one, readBody, unauthorized } from '@/server/http';
import { extend } from '@/server/rentals';

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const p = await apiPrincipal();
    if (!p) return unauthorized();
    const { id } = await params;
    const body = await readBody(request);

    const dueAt = new Date(one(body, 'dueAt') ?? '');
    if (Number.isNaN(dueAt.getTime())) return badRequest('dueAt must be a timestamp');

    const result = await extend(p, Number(id), dueAt);
    if (!result.ok) return badRequest(result.reason);
    return data({ id: Number(id), priceCents: result.priceCents });
  });
}
