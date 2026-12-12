import { apiPrincipal, badRequest, data, handle, unauthorized } from '@/server/http';
import { rebalance } from '@/server/capacity';

/** Suggestions, never actions. Moving a machine is a job somebody rides. */
export async function GET(request: Request) {
  return handle(async () => {
    const p = await apiPrincipal();
    if (!p) return unauthorized();
    const url = new URL(request.url);

    const dayRaw = url.searchParams.get('day');
    const day = dayRaw ? new Date(dayRaw) : new Date(Date.now() + 86_400_000);
    if (Number.isNaN(day.getTime())) return badRequest('day must be a date');

    return data({ day, transfers: await rebalance(p, day) });
  });
}
