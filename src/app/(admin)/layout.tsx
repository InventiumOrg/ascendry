import { NextIntlClientProvider } from 'next-intl';
import { getMessages } from 'next-intl/server';
import React from 'react';

import { CurrencyProvider } from '@/context/CurrencyContext';
import { LocaleProvider } from '@/context/LocaleContext';
import { TenantProvider } from '@/context/TenantContext';
import { readCurrency } from '@/lib/currency-cookie';
import { requireScreenPrincipal } from '@/lib/data-server';
import { getRate } from '@/lib/exchange-rate';
import { readLocale } from '@/lib/locale-cookie';
import { tenantOf } from '@/server/principal';

import AdminShell from './AdminShell';

/**
 * Nothing behind the session can be prerendered.
 *
 * Every screen under here reads a principal, and a principal is a session. The
 * cookie reads below already opt this subtree out of static rendering, but
 * saying so explicitly means a build does not first *attempt* to prerender
 * these pages and fail inside Clerk — which is a confusing way to learn that a
 * dashboard is per-user.
 */
export const dynamic = 'force-dynamic';

/**
 * Resolves the currency, rate, and language for every signed-in screen.
 *
 * It sits here and not in the root layout on purpose. Reading `cookies()` opts
 * a subtree out of static rendering, and in the root layout that was the whole
 * app — the landing page, pricing and the sign-in screens all became
 * server-rendered on demand for a preference none of them shows. These screens
 * are behind a session and dynamic regardless, so the cost lands where it was
 * already being paid.
 *
 * All three are resolved here rather than in the client, so the first paint is
 * already correct; a client that looked any of them up would render in
 * dollars and English for one frame and then flip.
 */
export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // This console belongs to people who run a rental business, and a membership
  // is what says somebody does. A signed-in visitor without one is a renter and
  // is sent to their own rentals instead.
  //
  // It used to *create* a business here, on first arrival at any signed-in
  // screen — which turned every renter who made an account into the owner-admin
  // of a tenant called "My business" (issue #2). Founding a business is now its
  // own act, at `/start`.
  //
  // Deliberately not awaited alongside the two reads below: those are
  // independent, while every screen under here depends on this having run.
  const principal = await requireScreenPrincipal();

  // The tenant's own row is fetched alongside the two preference reads: the
  // principal already names the tenant, so this only adds the business name
  // the header shows, and it does not gate the others.
  const [currency, rate, tenant, locale, messages] = await Promise.all([
    readCurrency(),
    getRate(),
    tenantOf(principal),
    readLocale(),
    getMessages(),
  ]);

  return (
    <TenantProvider
      tenant={{
        // The principal names a tenant, so a missing row means it was deleted
        // between those two queries. Naming it rather than rendering an empty
        // header says that out loud.
        name: tenant?.name ?? 'Unknown business',
        role: principal.role,
        // The shop's public address. Empty rather than a guessed slug: a link
        // to `/s/` with nothing after it is a 404 handed to a customer.
        slug: tenant?.slug ?? '',
      }}
    >
      <NextIntlClientProvider locale={locale} messages={messages}>
        <LocaleProvider initialLocale={locale}>
          <CurrencyProvider initialCurrency={currency} rate={rate}>
            <AdminShell>{children}</AdminShell>
          </CurrencyProvider>
        </LocaleProvider>
      </NextIntlClientProvider>
    </TenantProvider>
  );
}
