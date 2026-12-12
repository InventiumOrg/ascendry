import { apiPrincipal, data, forbidden, handle, unauthorized } from '@/server/http';
import { viewUrl } from '@/server/documents';

/**
 * A short-lived URL to look at one document.
 *
 * Deliberately its own request rather than a field on a list: a URL that sits in
 * rendered HTML is a URL that gets pasted into a chat, and it would still work
 * there. Every view is a decision somebody made, and it is logged as a request.
 */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const p = await apiPrincipal();
    if (!p) return unauthorized();
    const { id } = await params;

    const url = await viewUrl(p, Number(id));
    if (!url) return forbidden('Not allowed, or there is no image to show');
    return data({ url, expiresInSeconds: 120 });
  });
}
