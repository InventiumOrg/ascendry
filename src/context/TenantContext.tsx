'use client';

import { createContext, useContext, type ReactNode } from 'react';

import type { Role } from '@/lib/roles';

export type TenantView = {
  /** The business name, as the tenant row records it. */
  name: string;
  /** The signed-in person's role in that tenant. */
  role: Role;
  /**
   * The storefront slug: the shop is public at `/s/<slug>` and nowhere else.
   *
   * It rides along here because the layout already fetches the tenant row for
   * the name, and that row carries the slug — so naming the shop's own address
   * on screen costs no second query. Empty when the row is missing, which is
   * the one state `ShopLink` refuses to render.
   */
  slug: string;
};

const TenantContext = createContext<TenantView | undefined>(undefined);

/**
 * Which business the signed-in person is looking at, and as what.
 *
 * Both arrive as props from the `(admin)` layout, which has already resolved
 * the principal to create the tenant. Nothing is fetched here: a client that
 * looked the name up itself would render a blank or a placeholder for one
 * frame and then swap it, and the name is the one thing on screen that says
 * whose data this is — flickering it is worse than showing it late.
 *
 * It is a separate provider from `CurrencyProvider` because the two answer
 * different questions and change on different clocks. The currency flips when
 * somebody clicks the toggle; the tenant does not change at all within a
 * session.
 */
export function TenantProvider({
  children,
  tenant,
}: {
  children: ReactNode;
  tenant: TenantView;
}) {
  return <TenantContext.Provider value={tenant}>{children}</TenantContext.Provider>;
}

/**
 * The tenant, or `null` outside the provider.
 *
 * `null` rather than a throw, so a component can be dropped into a signed-out
 * screen without taking the page down. A caller that must have it should say
 * so by rendering nothing.
 */
export function useTenant(): TenantView | null {
  return useContext(TenantContext) ?? null;
}
