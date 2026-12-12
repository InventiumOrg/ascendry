import { apiPrincipal, badRequest, data, forbidden, handle, nullableNum, num, one, readBody, unauthorized } from '@/server/http';
import { advance, assign } from '@/server/jobs';

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const p = await apiPrincipal();
    if (!p) return unauthorized();
    const { id } = await params;
    const body = await readBody(request);

    const membershipId = num(one(body, 'assignedMembershipId'));
    if (membershipId !== undefined) {
      const ok = await assign(p, Number(id), membershipId);
      if (!ok) return forbidden('Not allowed, or no such job or courier');
      return data({ id: Number(id), assignedMembershipId: membershipId });
    }

    const status = one(body, 'status');
    if (!status || !['en_route', 'done', 'failed'].includes(status)) {
      return badRequest('status must be en_route, done or failed');
    }

    const ok = await advance(p, Number(id), status as 'en_route' | 'done' | 'failed', {
      note: one(body, 'note'),
      latitude: nullableNum(body, 'latitude'),
      longitude: nullableNum(body, 'longitude'),
    });

    if (!ok) return forbidden('Not allowed, or no such job');
    return data({ id: Number(id), status });
  });
}
