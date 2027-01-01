/**
 * Shared pieces of the domain layer.
 *
 * Unlike Inventium, which had to keep speaking the PascalCase dialect of the
 * REST services it replaced, nothing here has a legacy contract to honour.
 * `src/server` returns plain camelCase objects and `src/lib` passes them
 * through, so there is no mapping layer to keep in step.
 */

export type Pagination = {
  currentPage: number;
  totalPages: number;
  totalItems: number;
  itemsPerPage: number;
};

export function paginate(totalItems: number, page: number, limit: number): Pagination {
  return {
    currentPage: page,
    totalPages: Math.max(1, Math.ceil(totalItems / limit)),
    totalItems,
    itemsPerPage: limit,
  };
}

/** Read a positive integer query parameter, falling back when absent or junk. */
export function intParam(value: string | null | undefined, fallback: number): number {
  const n = Number.parseInt(String(value ?? ''), 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export function isoOrNow(d: Date | null | undefined): string {
  return (d ?? new Date()).toISOString();
}

/** Round a float to the precision distances are kept at, killing 0.1+0.2 drift. */
export function q(n: number): number {
  return Math.round(n * 1000) / 1000;
}

/** Milliseconds in the units a rental is quoted in. */
export const HOUR_MS = 3_600_000;
export const DAY_MS = 24 * HOUR_MS;
export const WEEK_MS = 7 * DAY_MS;

/**
 * Whole hours between two instants, rounded up, never below zero.
 *
 * Up, because a rental eleven minutes into its second hour has had the use of
 * that hour; and never below zero so an early return cannot earn a credit the
 * price list never offered.
 */
export function hoursBetween(from: Date, to: Date): number {
  return Math.max(0, Math.ceil((to.getTime() - from.getTime()) / HOUR_MS));
}

/**
 * A reference a person can read down a phone line.
 *
 * No `0`, `O`, `1`, `I` or `5`/`S`: the pairs people mishear and mistype. Six
 * characters out of a 26-letter alphabet is 300 million combinations, and the
 * uniqueness that matters is enforced by the index on `(tenant_id, reference)`
 * rather than by hoping.
 */
const REFERENCE_ALPHABET = 'ACDEFGHJKLMNPQRTUVWXYZ2346789';

export function newReference(): string {
  let out = '';
  for (let i = 0; i < 6; i += 1) {
    out += REFERENCE_ALPHABET[Math.floor(Math.random() * REFERENCE_ALPHABET.length)];
  }
  return out;
}

/** A clamp for percentages a form or a device reports. */
export function pct(value: number | null | undefined): number | null {
  if (value == null || !Number.isFinite(value)) return null;
  return Math.min(100, Math.max(0, Math.round(value)));
}

/**
 * The decoder a raw `sql` fragment holding a timestamp has to carry.
 *
 * Drizzle turns a driver value into a `Date` from the **column's** type, and a
 * raw fragment has no column — so `sql<Date>` on a `max(recorded_at)` or a
 * `coalesce(...)` is a promise TypeScript believes and the driver does not
 * keep: what arrives is the string Postgres sent. The lie survives the server,
 * the typechecker and the build, and lands as `toISOString is not a function`
 * in somebody's browser.
 *
 * The same trap as the numeric fragments all over this file's callers, which
 * is why they all carry `.mapWith(Number)`. Timestamps need one too:
 *
 * ```ts
 * const lastMoved = sql<Date | null>`(select max(...))`.mapWith(asDate);
 * ```
 *
 * Null passes through, because "never moved" is a real answer and `new
 * Date(null)` is the epoch, which would read as 1970 on screen.
 */
export function asDate(value: unknown): Date | null {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value;
  const at = new Date(value as string);
  return Number.isNaN(at.getTime()) ? null : at;
}
