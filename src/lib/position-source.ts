/**
 * The one module a real magnet-tag feed replaces.
 *
 * Positions arrive today from the seeder and from staff actions. When tags are
 * fitted they will arrive at `POST /api/v1/ingest/positions`, which is already
 * built and already writes through `src/server/positions.ts` — so the only thing
 * missing is hardware, not code.
 *
 * This file holds what a device feed needs and nothing else: how a report is
 * authenticated, and how its fields are read. It mirrors
 * `src/lib/exchange-rate.ts`, which is the same shape of seam for a live
 * currency rate: the application already calls it, and turning a provider on is
 * a change here alone.
 *
 * **Nothing is registered.** `INGEST_TOKEN` unset means the endpoint refuses
 * every report, which is the right default for a door that no device is yet
 * knocking on.
 */

import type { PositionSource } from '@/server/positions';

export type TagReport = {
  tagId: string;
  latitude: number;
  longitude: number;
  batteryPct?: number | null;
  accuracyM?: number | null;
  recordedAt?: Date;
};

export type IngestRejection =
  | 'not-configured'
  | 'bad-token'
  | 'bad-body'
  | 'unknown-tag'
  | 'stale';

/**
 * Whether a report carries the shared secret.
 *
 * A bearer token and not a session: a tag is a device, not a person, and it has
 * no business holding a Clerk session. The token says "a device of ours";
 * `vehicleForTag` says which vehicle, and the tenant comes from that vehicle
 * rather than from the request — so a leaked token still cannot write a
 * position onto another operator's machine.
 *
 * Compared with a constant-time compare, because a plain `===` on a secret
 * leaks its prefix to anybody willing to time enough requests.
 */
export function tokenAccepted(presented: string | null): boolean {
  const expected = process.env.INGEST_TOKEN;
  if (!expected || !presented) return false;
  if (presented.length !== expected.length) return false;

  let difference = 0;
  for (let i = 0; i < expected.length; i += 1) {
    difference |= presented.charCodeAt(i) ^ expected.charCodeAt(i);
  }
  return difference === 0;
}

export function ingestConfigured(): boolean {
  return Boolean(process.env.INGEST_TOKEN);
}

/** Reports older than this are refused: a day-old fix is not where it is now. */
const MAX_AGE_MS = 6 * 60 * 60 * 1000;

/**
 * Read a report off a request body, or say why not.
 *
 * Strict on purpose. A device that sends a string where a number belongs, or a
 * timestamp from next week, is a device with a bug — and accepting its reading
 * would put a wrong pin on a map that claims to be measured.
 */
export function readReport(
  body: unknown,
): { ok: true; report: TagReport } | { ok: false; reason: IngestRejection } {
  if (typeof body !== 'object' || body === null) return { ok: false, reason: 'bad-body' };
  const raw = body as Record<string, unknown>;

  const tagId = typeof raw.tag_id === 'string' ? raw.tag_id.trim() : '';
  const latitude = Number(raw.lat ?? raw.latitude);
  const longitude = Number(raw.lng ?? raw.longitude);

  if (!tagId) return { ok: false, reason: 'bad-body' };
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return { ok: false, reason: 'bad-body' };
  }
  if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
    return { ok: false, reason: 'bad-body' };
  }

  let recordedAt = new Date();
  if (raw.recorded_at !== undefined) {
    const parsed = new Date(String(raw.recorded_at));
    if (Number.isNaN(parsed.getTime())) return { ok: false, reason: 'bad-body' };
    // A reading from the future is a clock that is wrong, not a position.
    if (parsed.getTime() > Date.now() + 60_000) return { ok: false, reason: 'stale' };
    if (Date.now() - parsed.getTime() > MAX_AGE_MS) return { ok: false, reason: 'stale' };
    recordedAt = parsed;
  }

  const batteryRaw = raw.battery_pct ?? raw.batteryPct;
  const accuracyRaw = raw.accuracy_m ?? raw.accuracyM;

  return {
    ok: true,
    report: {
      tagId,
      latitude,
      longitude,
      batteryPct: batteryRaw == null ? null : Number(batteryRaw),
      accuracyM: accuracyRaw == null ? null : Number(accuracyRaw),
      recordedAt,
    },
  };
}

/** What a report from a tag is recorded as. One value, named in one place. */
export const TAG_SOURCE: PositionSource = 'magnet_tag';
