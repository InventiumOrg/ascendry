import { apiPrincipal, badRequest, data, handle, unauthorized } from '@/server/http';
import { demandVsSupply, FORECAST_METHOD } from '@/server/capacity';

export async function GET(request: Request) {
  return handle(async () => {
    const p = await apiPrincipal();
    if (!p) return unauthorized();
    const url = new URL(request.url);

    const dayRaw = url.searchParams.get('day');
    const day = dayRaw ? new Date(dayRaw) : new Date();
    if (Number.isNaN(day.getTime())) return badRequest('day must be a date');

    const weeks = Number(url.searchParams.get('weeks') ?? '8');

    return data({
      day,
      // The method travels with the figure, always. A forecast whose rule is
      // not on the screen beside it is a number asking to be trusted.
      method: FORECAST_METHOD,
      points: await demandVsSupply(p, day, { weeks: Number.isFinite(weeks) ? weeks : 8 }),
    });
  });
}
