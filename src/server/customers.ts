/**
 * Whoever is renting.
 *
 * A customer row is created by the booking, not by a sign-up: most renters are
 * tourists who will rent once and never return, and making an account a
 * precondition would lose the booking. An account can be claimed afterwards,
 * which is `claimCustomer`.
 *
 * Customers are tenant-scoped like everything else. The same person renting
 * from two operators is two rows, which is correct: neither operator is
 * entitled to the other's record of them.
 */

import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm';

import { db } from '@/db';
import { customers, idDocuments, rentals } from '@/db/schema';
import { canOperateCounter, type Principal } from '@/lib/roles';

export type Customer = {
  id: number;
  name: string;
  phone: string;
  email: string;
  country: string;
  isGuest: boolean;
  clerkUserId: string | null;
  createdAt: Date;
  /** How many rentals they have had, so a counter can see a repeat customer. */
  rentalCount: number;
};

export type CustomerInput = {
  name: string;
  phone?: string;
  email?: string;
  country?: string;
  clerkUserId?: string | null;
};

export async function listCustomers(
  p: Principal,
  filter: { search?: string; limit?: number } = {},
): Promise<Customer[]> {
  const conditions = [eq(customers.tenantId, p.tenantId)];
  if (filter.search) {
    const needle = `%${filter.search.trim().toLowerCase()}%`;
    conditions.push(
      sql`(lower(${customers.name}) like ${needle} or ${customers.phone} like ${needle} or lower(${customers.email}) like ${needle})`,
    );
  }

  return db
    .select({
      id: customers.id,
      name: customers.name,
      phone: customers.phone,
      email: customers.email,
      country: customers.country,
      isGuest: customers.isGuest,
      clerkUserId: customers.clerkUserId,
      createdAt: customers.createdAt,
      rentalCount: sql<number>`(
        select count(*) from ${rentals} where ${rentals.customerId} = ${customers.id}
      )`.mapWith(Number),
    })
    .from(customers)
    .where(and(...conditions))
    .orderBy(desc(customers.createdAt))
    .limit(filter.limit ?? 200);
}

export async function getCustomer(p: Principal, id: number): Promise<Customer | null> {
  const [row] = await db
    .select({
      id: customers.id,
      name: customers.name,
      phone: customers.phone,
      email: customers.email,
      country: customers.country,
      isGuest: customers.isGuest,
      clerkUserId: customers.clerkUserId,
      createdAt: customers.createdAt,
      rentalCount: sql<number>`(
        select count(*) from ${rentals} where ${rentals.customerId} = ${customers.id}
      )`.mapWith(Number),
    })
    .from(customers)
    .where(and(eq(customers.id, id), eq(customers.tenantId, p.tenantId)));
  return row ?? null;
}

/**
 * Find a customer by phone, or create one.
 *
 * Phone and not email, because a phone number is what a Vietnamese rental
 * counter actually asks for and what it will use to chase a late return. Email
 * is often absent or mistyped on a form filled in on a phone.
 *
 * Tenant-scoped, and the lookup is exact: a fuzzy match that merged two people
 * with similar numbers would hand one person's rental history to another.
 */
export async function upsertByPhone(
  tenantId: number,
  input: CustomerInput,
): Promise<number> {
  const phone = (input.phone ?? '').replace(/\s+/g, '');

  if (phone) {
    const [existing] = await db
      .select({ id: customers.id, clerkUserId: customers.clerkUserId })
      .from(customers)
      .where(and(eq(customers.tenantId, tenantId), eq(customers.phone, phone)))
      .limit(1);

    if (existing) {
      // An account is attached only to a record that has none. Re-pointing a
      // row that already belongs to somebody would hand one person's rental
      // history to another, and a phone number typed into a public booking form
      // is not proof of anything: a renter who mistypes a digit and lands on a
      // stranger's record must not inherit it. Claiming an existing record is
      // `claimCustomer`, which asks for the reference as well.
      const attach = input.clerkUserId && existing.clerkUserId === null;

      // Keep the record current without overwriting what is there with blanks.
      await db
        .update(customers)
        .set({
          ...(input.name.trim() ? { name: input.name.trim() } : {}),
          ...(input.email ? { email: input.email.trim() } : {}),
          ...(input.country ? { country: input.country } : {}),
          ...(attach ? { clerkUserId: input.clerkUserId, isGuest: false } : {}),
        })
        .where(eq(customers.id, existing.id));
      return existing.id;
    }
  }

  const [row] = await db
    .insert(customers)
    .values({
      tenantId,
      name: input.name.trim(),
      phone,
      email: (input.email ?? '').trim(),
      country: input.country ?? '',
      isGuest: !input.clerkUserId,
      clerkUserId: input.clerkUserId ?? null,
    })
    .returning({ id: customers.id });

  return row.id;
}

/**
 * Attach a Clerk account to a customer record created as a guest.
 *
 * Called when someone who booked as a guest signs up and quotes their
 * reference. `is_guest` goes false but is not rewritten on the rentals they
 * already made, because those *were* guest rentals and the history should say
 * so.
 */
export async function claimCustomer(
  tenantId: number,
  customerId: number,
  clerkUserId: string,
): Promise<boolean> {
  const updated = await db
    .update(customers)
    .set({ clerkUserId, isGuest: false })
    .where(
      and(
        eq(customers.id, customerId),
        eq(customers.tenantId, tenantId),
        isNull(customers.clerkUserId),
      ),
    )
    .returning({ id: customers.id });
  return updated.length > 0;
}

/**
 * Every customer record a signed-in renter holds, across all businesses.
 *
 * This replaces `customerForUser(tenantId, userId)`, which asked the question
 * with a tenant in it. A renter is a member of no tenant, so the only tenant
 * their session could supply was the one wrongly created for them, and the
 * answer was always "no record" (issue #2). The renter's Clerk id is the scope
 * on its own: it matches only rows a business has already attached to this
 * account.
 */
export async function customerRecordsForUser(
  clerkUserId: string,
): Promise<{ id: number; tenantId: number; phone: string }[]> {
  return db
    .select({ id: customers.id, tenantId: customers.tenantId, phone: customers.phone })
    .from(customers)
    .where(eq(customers.clerkUserId, clerkUserId));
}

export async function updateCustomer(
  p: Principal,
  id: number,
  input: Partial<CustomerInput>,
): Promise<boolean> {
  if (!canOperateCounter(p)) return false;
  const updated = await db
    .update(customers)
    .set({
      ...(input.name !== undefined ? { name: input.name.trim() } : {}),
      ...(input.phone !== undefined ? { phone: input.phone.replace(/\s+/g, '') } : {}),
      ...(input.email !== undefined ? { email: input.email.trim() } : {}),
      ...(input.country !== undefined ? { country: input.country } : {}),
    })
    .where(and(eq(customers.id, id), eq(customers.tenantId, p.tenantId)))
    .returning({ id: customers.id });
  return updated.length > 0;
}

/**
 * Whether this customer may legally ride a type that demands a licence.
 *
 * Answers from `id_documents` only, and only from a document that is verified
 * and not expired. The traditional flow does not create documents — the counter
 * holds paper — so this returns `unknown` there rather than `no`: "we have not
 * checked" and "they may not ride" are different answers and conflating them
 * would refuse half the trade.
 */
export async function licenceStanding(
  p: Principal,
  customerId: number,
  requiredClass?: string,
): Promise<{ standing: 'ok' | 'expired' | 'wrong-class' | 'pending' | 'unknown'; detail: string }> {
  const rows = await db
    .select({
      status: idDocuments.status,
      licenceClass: idDocuments.licenceClass,
      expiresAt: idDocuments.expiresAt,
    })
    .from(idDocuments)
    .where(
      and(
        eq(idDocuments.tenantId, p.tenantId),
        eq(idDocuments.customerId, customerId),
        eq(idDocuments.kind, 'driver_licence'),
      ),
    )
    .orderBy(desc(idDocuments.createdAt));

  if (rows.length === 0) return { standing: 'unknown', detail: 'No licence on file' };

  const verified = rows.filter((r) => r.status === 'verified');
  if (verified.length === 0) {
    return { standing: 'pending', detail: 'Licence uploaded, not yet verified' };
  }

  const today = new Date().toISOString().slice(0, 10);
  const live = verified.filter((r) => !r.expiresAt || r.expiresAt >= today);
  if (live.length === 0) {
    return { standing: 'expired', detail: `Expired ${verified[0].expiresAt}` };
  }

  if (requiredClass) {
    const held = live.map((r) => r.licenceClass).filter(Boolean);
    if (held.length > 0 && !held.includes(requiredClass)) {
      return {
        standing: 'wrong-class',
        detail: `Holds ${held.join(', ')}; needs ${requiredClass}`,
      };
    }
  }

  return { standing: 'ok', detail: `Verified${live[0].expiresAt ? `, to ${live[0].expiresAt}` : ''}` };
}
