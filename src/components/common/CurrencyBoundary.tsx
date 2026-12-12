import type { ReactNode } from 'react';

import { CurrencyProvider } from '@/context/CurrencyContext';
import { readCurrency } from '@/lib/currency-cookie';
import { getRate } from '@/lib/exchange-rate';

/**
 * Resolves the currency and the rate for a surface outside the signed-in shell.
 *
 * `<Money>` is a Client Component that reads its currency from context, which
 * the `(admin)` layout provides for every signed-in screen. The storefront and a
 * customer's own booking page sit outside that layout and show money too, so
 * they need the same two values resolved the same way — on the server, before
 * the first paint, rather than in the browser where every figure on the page
 * would render in dollars for one frame and then flip.
 *
 * It is not in the root layout for the reason the admin layout gives: reading
 * cookies there would opt the landing page, the pricing page and the sign-in
 * screens out of static rendering for a preference none of them shows. These
 * pages read the database and are dynamic regardless.
 */
export async function CurrencyBoundary({ children }: { children: ReactNode }) {
  const [currency, rate] = await Promise.all([readCurrency(), getRate()]);

  return (
    <CurrencyProvider initialCurrency={currency} rate={rate}>
      {children}
    </CurrencyProvider>
  );
}

export default CurrencyBoundary;
