import { apiPrincipal, data, handle, notFound, unauthorized } from '@/server/http';
import {
  balanceOf,
  custodyOf,
  eventsOf,
  getRental,
  paymentsOf,
} from '@/server/rentals';

/** The rental, its event chain, its money and whose paper is in the drawer. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const p = await apiPrincipal();
    if (!p) return unauthorized();
    const { id } = await params;
    const rental = await getRental(p, Number(id));
    if (!rental) return notFound('Rental');

    const [events, money, custody] = await Promise.all([
      eventsOf(p, rental.id),
      paymentsOf(p, rental.id),
      custodyOf(p, rental.id),
    ]);

    return data({ rental, balance: balanceOf(rental), events, payments: money, custody });
  });
}
