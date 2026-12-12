import { redirect } from 'next/navigation';
import type { NextRequest } from 'next/server';

/**
 * Turns a typed reference into the address it names.
 *
 * A route handler rather than a server action, because the finder is a plain
 * GET form and this is the one line of work between the query string and the
 * page: normalise the case, strip the spaces somebody read down a phone, and
 * redirect. An unknown reference lands on `/r/<ref>`, which answers 404 — the
 * same answer as a reference that never existed, so this is not an oracle for
 * guessing at them.
 */
export function GET(request: NextRequest) {
  const raw = request.nextUrl.searchParams.get('reference') ?? '';
  const reference = raw.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  if (!reference) redirect('/r');
  redirect(`/r/${reference}`);
}
