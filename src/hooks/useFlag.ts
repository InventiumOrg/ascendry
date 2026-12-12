'use client';

import { useFlags } from 'launchdarkly-react-client-sdk';

import { flagDefault, flagKey, type FlagName } from '@/lib/flags';

/**
 * One flag, with its default when LaunchDarkly is not configured.
 *
 * `useFlags()` returns an empty object when no client-side id is set, so the
 * fallback is not a nicety: without it every flag would read `undefined` and
 * the surfaces behind them would all be off on a developer's machine.
 */
export function useFlag(name: FlagName): boolean {
  const flags = useFlags();
  const value = flags[flagKey(name)];
  return typeof value === 'boolean' ? value : flagDefault(name);
}
