/**
 * Feature flags, and what each one is actually for.
 *
 * LaunchDarkly evaluates these in the browser; `src/components/launchdarkly`
 * holds the provider. Unset, every flag reads its default here and the
 * application runs unflagged — which is the state a developer and a fresh
 * deployment are both in, and neither should have to configure LaunchDarkly to
 * see a working product.
 *
 * A flag gates a **surface**, never a schema shape. `renter-online-payments` is
 * the clearest case: the `payments` table already has an `online` method and a
 * `pending` status, so turning the flag on reveals a checkout rather than
 * migrating anything. A flag that needed a migration to flip would not be a
 * flag.
 */

export const FLAGS = {
  /**
   * Whether a renter can pay online at booking.
   *
   * Off: the booking screen says what will be due on collection, and the
   * counter records the money when it is taken. On: a processor writes through
   * the `online` payment method. Off by default, because no processor is wired
   * for renter payments — operator subscriptions are Clerk Billing's business
   * and are not behind this flag.
   */
  renterOnlinePayments: { key: 'renter-online-payments', default: false },

  /**
   * Whether hotels and homestays can see availability and book for a guest.
   *
   * Off by default: the partner surface is built, but an operator should choose
   * when their stock becomes visible to a third party.
   */
  partnerChannel: { key: 'partner-channel', default: false },

  /**
   * Whether the magnet-tag ingest endpoint accepts reports.
   *
   * The endpoint also demands a bearer token, so this is the second of two
   * locks rather than the only one. On by default: a device that has a token
   * and a fitted tag should be able to report without a flag standing in the
   * way, and the token is what actually decides.
   */
  magnetTagIngest: { key: 'magnet-tag-ingest', default: true },
} as const;

export type FlagName = keyof typeof FLAGS;

/** The LaunchDarkly key for a flag, for the provider and the hook to agree on. */
export function flagKey(name: FlagName): string {
  return FLAGS[name].key;
}

export function flagDefault(name: FlagName): boolean {
  return FLAGS[name].default;
}
