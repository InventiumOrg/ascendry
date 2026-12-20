/**
 * Which tenants were created for somebody who only ever wanted to rent?
 *
 * Until the fix for issue #2, reaching any signed-in screen created a tenant for
 * whoever got there — so a renter who made an account became the owner-admin of
 * a business called "My business", with a Clerk organization attached. Those
 * rows are still in the database and nothing in the app will ever use them.
 *
 * **This script only reads.** It deletes nothing, in the database or in Clerk.
 * Deleting a tenant cascades to twenty tables, and `plan-clerk-orgs.md` records
 * the rule that an organization's deletion must never cascade to the fleet
 * behind it, so the removal is a separate, deliberate step taken by a person
 * who has read this report first.
 *
 *     npx tsx scripts/renter-tenants.ts
 *
 * A tenant is listed when it has **no stations, no vehicles and no rentals** —
 * nothing a rental business would have — and is marked `looks like a renter`
 * when its owner also holds a customer row somewhere, which is the positive
 * evidence that the person rents rather than lets. A brand-new operator who has
 * genuinely not added a station yet looks the same from the rows alone, which is
 * exactly why this asks a person to decide instead of deleting.
 */

import '../src/db/load-env';

import { eq, sql } from 'drizzle-orm';

import { db, pool } from '../src/db';
import { customers, memberships, rentals, stations, tenants, vehicles } from '../src/db/schema';

async function main() {
  const rows = await db
    .select({
      id: tenants.id,
      name: tenants.name,
      slug: tenants.slug,
      ownerUserId: tenants.ownerUserId,
      clerkOrgId: tenants.clerkOrgId,
      stations: sql<number>`(
        select count(*) from ${stations} where ${stations.tenantId} = ${tenants.id}
      )`.mapWith(Number),
      vehicles: sql<number>`(
        select count(*) from ${vehicles} where ${vehicles.tenantId} = ${tenants.id}
      )`.mapWith(Number),
      rentals: sql<number>`(
        select count(*) from ${rentals} where ${rentals.tenantId} = ${tenants.id}
      )`.mapWith(Number),
      members: sql<number>`(
        select count(*) from ${memberships} where ${memberships.tenantId} = ${tenants.id}
      )`.mapWith(Number),
    })
    .from(tenants)
    .orderBy(tenants.id);

  const empty = rows.filter((t) => t.stations === 0 && t.vehicles === 0 && t.rentals === 0);

  console.log(`${rows.length} tenants, ${empty.length} with no stations, vehicles or rentals.\n`);

  if (empty.length === 0) {
    console.log('Nothing to review.');
    return;
  }

  for (const t of empty) {
    // Does the owner rent from somebody? A customer row anywhere under their
    // Clerk id says they are on the renting side of this product.
    const [renter] = await db
      .select({ n: sql<number>`count(*)`.mapWith(Number) })
      .from(customers)
      .where(eq(customers.clerkUserId, t.ownerUserId));

    const verdict =
      (renter?.n ?? 0) > 0
        ? 'looks like a renter — has customer rows of their own'
        : t.members === 1
          ? 'empty, single member — check before removing'
          : 'empty, but has staff — probably a real new operator';

    console.log(
      [
        `#${t.id}`.padEnd(6),
        t.name.padEnd(28),
        `/s/${t.slug}`.padEnd(32),
        `owner ${t.ownerUserId}`.padEnd(42),
        t.clerkOrgId ? 'org attached' : 'no org',
        '·',
        verdict,
      ].join(' '),
    );
  }

  console.log(
    '\nRead-only. To remove any of these, delete the tenant and its Clerk organization',
    '\ndeliberately, one at a time, after checking the owner with Clerk.',
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
