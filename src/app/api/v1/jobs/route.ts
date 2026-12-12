import { apiPrincipal, data, handle, unauthorized } from '@/server/http';
import { couriers, listJobs, type JobStatus } from '@/server/jobs';

export async function GET(request: Request) {
  return handle(async () => {
    const p = await apiPrincipal();
    if (!p) return unauthorized();
    const url = new URL(request.url);

    if (url.searchParams.get('couriers')) return data(await couriers(p));

    const status = url.searchParams.getAll('status') as JobStatus[];
    return data(
      await listJobs(p, {
        status: status.length > 0 ? status : undefined,
        kind: (url.searchParams.get('kind') as 'delivery' | 'collection') ?? undefined,
        mine: url.searchParams.get('mine') === '1',
      }),
    );
  });
}
