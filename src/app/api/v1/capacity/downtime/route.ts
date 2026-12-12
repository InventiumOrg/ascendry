import { apiPrincipal, data, handle, unauthorized } from '@/server/http';
import { downtime } from '@/server/capacity';

export async function GET(request: Request) {
  return handle(async () => {
    const p = await apiPrincipal();
    if (!p) return unauthorized();
    const url = new URL(request.url);
    const horizonDays = Number(url.searchParams.get('horizonDays') ?? '30');

    return data(
      await downtime(p, {
        horizonDays: Number.isFinite(horizonDays) ? horizonDays : 30,
      }),
    );
  });
}
