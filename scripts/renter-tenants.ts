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
import { customers } from '../src/db/schema';

type Row = Record<string, unknown>;

/**
 * The counts, written as raw SQL with the table names spelled out.
 *
 * Not as correlated subqueries in a drizzle `select`: drizzle strips the table
 * qualifiers from a `sql` fragment in select position when the query has no
 * joins, so `${stations.tenantId} = ${tenants.id}` comes out as
 * `"tenant_id" = "id"` and the `"id"` binds to `stations.id`. The first version
 * of this script did exactly that and reported every tenant as non-empty.
 */
async function main() {
  const result: { rows?: Row[] } | Row[] = await db.execute(sql`
    select
      t.id,
      t.name,
      t.slug,
      t.owner_user_id,
      t.clerk_org_id,
      (select count(*) from stations s where s.tenant_id = t.id) as stations,
      (select count(*) from vehicles v where v.tenant_id = t.id) as vehicles,
      (select count(*) from rentals r where r.tenant_id = t.id) as rentals,
      (select count(*) from memberships m where m.tenant_id = t.id) as members
    from tenants t
    order by t.id
  `);

  const rows = ((Array.isArray(result) ? result : (result.rows ?? [])) as Row[]).map((r) => ({
    id: Number(r.id),
    name: String(r.name),
    slug: String(r.slug),
    ownerUserId: String(r.owner_user_id),
    clerkOrgId: r.clerk_org_id ? String(r.clerk_org_id) : null,
    stations: Number(r.stations),
    vehicles: Number(r.vehicles),
    rentals: Number(r.rentals),
    members: Number(r.members),
  }));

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
      t.members === 0
        ? 'orphan — nothing in it and nobody in it'
        : (renter?.n ?? 0) > 0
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
