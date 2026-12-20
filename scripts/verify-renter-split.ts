/**
 * Does a renter without a tenant actually see their own rentals?
 *
 * The defect in issue #2 was invisible to the compiler and to the build: every
 * query was well typed, and the tenant it was scoped by was simply the wrong
 * one. So it is checked here, against real rows, the way
 * `verify-data-layer.ts` checks scoping.
 *
 *     npx tsx scripts/verify-renter-split.ts
 *
 * It borrows one guest customer for the length of the run — attaches a throwaway
 * Clerk id, reads through the renter path, then puts the row back exactly as it
 * found it, in a `finally` so an assertion failure still restores it. Nothing
 * else is written and nothing is deleted.
 */

import '../src/db/load-env';

import { and, eq, isNull, sql } from 'drizzle-orm';

import { db, pool } from '../src/db';
import { customers, rentals } from '../src/db/schema';
import { claimCustomer, customerRecordsForUser } from '../src/server/customers';
import { principalFor } from '../src/server/principal';
import { rentalsForUser } from '../src/server/rentals';

let failures = 0;
function check(name: string, ok: boolean, detail = '') {
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failures += 1;
}

async function main() {
  const renterId = `verify-renter-${Date.now()}`;
  const otherId = `verify-other-${Date.now()}`;

  // A guest customer who has rentals. Guest, so nothing is taken from a real
  // account, and with rentals so there is something to fail to see.
  const [guest] = await db
    .select({
      id: customers.id,
      tenantId: customers.tenantId,
      phone: customers.phone,
      isGuest: customers.isGuest,
    })
    .from(customers)
    .where(
      and(
        isNull(customers.clerkUserId),
        sql`exists (select 1 from ${rentals} where ${rentals.customerId} = ${customers.id})`,
      ),
    )
    .limit(1);

  if (!guest) {
    console.log('No guest customer with rentals in this database. Seed one first.');
    return;
  }

  // Counted in its own query rather than as a correlated subquery in the select
  // above. Drizzle renders a `sql` fragment in *select* position with the table
  // qualifiers stripped when the query has no joins, so `${rentals.customerId} =
  // ${customers.id}` comes out as `"customer_id" = "id"` and the `"id"` binds to
  // `rentals.id`. Counting here keeps the comparison honest.
  const [counted] = await db
    .select({ n: sql<number>`count(*)`.mapWith(Number) })
    .from(rentals)
    .where(eq(rentals.customerId, guest.id));
  const expected = counted?.n ?? 0;

  console.log(
    `Borrowing customer #${guest.id} (tenant ${guest.tenantId}, ${expected} rentals).\n`,
  );

  try {
    // Before: an account nobody has attached sees nothing. This is also the
    // state the old code was permanently stuck in.
    check('a fresh account has no rentals', (await rentalsForUser(renterId)).length === 0);

    // A renter holds no membership, so no principal. "No principal" must mean
    // renter, not "make them a business".
    check('a renter resolves to no principal', (await principalFor(renterId)) === null);

    // The claim, keyed on the rental's tenant — the fix in `claim()`.
    check(
      'a guest record can be claimed',
      await claimCustomer(guest.tenantId, guest.id, renterId),
    );

    // After: the rentals are readable with the Clerk id alone, across tenants.
    const mine = await rentalsForUser(renterId);
    check(
      'the claimed rentals are now visible',
      mine.length === expected,
      `${mine.length} of ${expected}`,
    );
    check(
      'each rental names the business it came from',
      mine.length > 0 && mine.every((r) => r.tenantName && r.tenantName !== 'Unknown business'),
      mine[0]?.tenantName ?? '',
    );
    check(
      'every rental belongs to the borrowed customer',
      mine.every((r) => r.customerId === guest.id),
    );

    const records = await customerRecordsForUser(renterId);
    check(
      'the customer record is found without a tenant',
      records.length === 1 && records[0].id === guest.id,
    );

    // A record already on somebody's account cannot be taken from them. This is
    // the guard that lets `claim()` drop its tenant comparison safely.
    check(
      'a second account cannot claim the same record',
      (await claimCustomer(guest.tenantId, guest.id, otherId)) === false,
    );
    check('and sees nothing', (await rentalsForUser(otherId)).length === 0);
  } finally {
    await db
      .update(customers)
      .set({ clerkUserId: null, isGuest: guest.isGuest })
      .where(eq(customers.id, guest.id));
    console.log(`\nRestored customer #${guest.id} to a guest record.`);
  }

  console.log(failures === 0 ? '\nAll checks passed.' : `\n${failures} check(s) failed.`);
  if (failures > 0) process.exitCode = 1;
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
