/**
 * The database handle.
 *
 * One pool per process, reused across hot reloads in development and across
 * warm invocations in production. On Vercel each serverless instance holds its
 * own small pool, so point DATABASE_URL at a pooled endpoint (Neon's `-pooler`
 * host, or any PgBouncer) rather than the direct one.
 */

import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';

import * as schema from './schema';

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error(
    'DATABASE_URL is not set. Copy .env.example to .env.local and point it at your Postgres.',
  );
}

const globalForDb = globalThis as unknown as { __ascendryPool?: Pool };

const pool =
  globalForDb.__ascendryPool ??
  new Pool({
    connectionString,
    // Small, but never 1. A pool of one deadlocks against itself the moment a
    // single request holds a connection in a transaction and then fans out:
    // requireScreenPrincipal opens a transaction, the dashboard then runs its
    // seven queries through Promise.all, and those wait for a connection that
    // cannot free until the transaction they are blocking finishes. The result
    // is "timeout exceeded when trying to connect" after connectionTimeoutMillis
    // on every signed-in page, while public pages — fewer, serial queries —
    // survive and make it look like the database is fine.
    //
    // Guarding the connection count is the pooler's job, which is why
    // DATABASE_URL must point at Neon's `-pooler` host (see above); PgBouncer
    // absorbs many client connections so each instance does not have to.
    max: process.env.VERCEL ? 5 : 10,
    idleTimeoutMillis: 30_000,
    // Neon scale-to-zero means the first connect after an idle period pays a
    // cold start, so this is a wake-up budget, not just a network timeout.
    connectionTimeoutMillis: 15_000,
  });

if (process.env.NODE_ENV !== 'production') {
  globalForDb.__ascendryPool = pool;
}

export const db = drizzle(pool, { schema });
export { pool, schema };
