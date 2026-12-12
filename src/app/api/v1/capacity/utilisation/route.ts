import { apiPrincipal, data, handle, unauthorized } from '@/server/http';
import { utilisation, utilisationTotals } from '@/server/capacity';

/** Hours earned against hours available, per machine, over a window. */
export async function GET(request: Request) {
  return handle(async () => {
    const p = await apiPrincipal();
    if (!p) return unauthorized();
    const url = new URL(request.url);

    const days = Number(url.searchParams.get('days') ?? '30');
    const to = new Date();
    const from = new Date(to.getTime() - (Number.isFinite(days) ? days : 30) * 86_400_000);

    const rows = await utilisation(p, { from, to }, {
      stationId: url.searchParams.get('stationId')
        ? Number(url.searchParams.get('stationId'))
        : undefined,
    });

    return data({
      from,
      to,
      totals: utilisationTotals(rows),
      rows,
      method: 'Hours rented divided by hours available, which excludes time off the road',
    });
  });
}
