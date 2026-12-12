import { apiPrincipal, badRequest, data, forbidden, handle, one, readBody, unauthorized } from '@/server/http';
import { reject, verify } from '@/server/documents';

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const p = await apiPrincipal();
    if (!p) return unauthorized();
    const { id } = await params;
    const body = await readBody(request);

    const outcome = one(body, 'outcome');
    if (outcome === 'rejected') {
      const reason = one(body, 'reason') ?? '';
      if (!reason) return badRequest('A rejection needs a reason');
      const ok = await reject(p, Number(id), reason);
      if (!ok) return forbidden('Not allowed, or no such document');
      return data({ id: Number(id), status: 'rejected' });
    }

    const ok = await verify(p, Number(id), {
      // Only the last four characters are kept, whatever is sent.
      numberLast4: one(body, 'numberLast4'),
      licenceClass: one(body, 'licenceClass'),
      issuingCountry: one(body, 'issuingCountry'),
      expiresAt: one(body, 'expiresAt') || null,
    });

    if (!ok) return forbidden('Not allowed, or no such document');
    return data({ id: Number(id), status: 'verified' });
  });
}
