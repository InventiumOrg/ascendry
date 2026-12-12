import { apiPrincipal, badRequest, data, forbidden, handle, num, one, readBody, unauthorized } from '@/server/http';
import { paymentsOf, recordPayment } from '@/server/rentals';

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const p = await apiPrincipal();
    if (!p) return unauthorized();
    const { id } = await params;
    return data(await paymentsOf(p, Number(id)));
  });
}

/** Records money; charges nobody. The 'online' method is the processor's seam. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const p = await apiPrincipal();
    if (!p) return unauthorized();
    const { id } = await params;
    const body = await readBody(request);

    const kind = one(body, 'kind');
    const amountCents = num(one(body, 'amountCents'));
    if (!kind || !['deposit', 'balance', 'refund', 'late_fee'].includes(kind)) {
      return badRequest('kind must be deposit, balance, refund or late_fee');
    }
    if (amountCents === undefined) return badRequest('amountCents is required');

    const paymentId = await recordPayment(p, Number(id), {
      kind: kind as 'deposit' | 'balance' | 'refund' | 'late_fee',
      amountCents,
      method: (one(body, 'method') ?? 'cash') as 'cash' | 'card' | 'transfer' | 'online',
      reference: one(body, 'reference'),
    });

    if (paymentId === null) return forbidden('Not allowed, or no such rental');
    return data({ id: paymentId }, 201);
  });
}
