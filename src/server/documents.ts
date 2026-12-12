/**
 * Identity documents — the only module that touches S3.
 *
 * An ID card and a driving licence are the most sensitive data this product
 * holds, so the rules are in one file and the file is small:
 *
 * - **The image never passes through the application.** The browser uploads it
 *   straight to S3 with a presigned PUT, and reads it back through a presigned
 *   GET that lives for minutes. A serverless function with a 4.5 MB body limit
 *   is a bad pipe for a phone camera photograph anyway.
 * - **The bucket holds the image; the database holds a key, the last four
 *   characters of the number, and an outcome.** A report, a join or a stray
 *   `select *` cannot spill an identity.
 * - **Deletion is promised twice.** `purge_after` is a date this application
 *   acts on, and the bucket carries a lifecycle rule for the same horizon. A
 *   retention promise only the app keeps is one that a forgotten branch breaks.
 * - **Only `canViewDocuments` opens one**, and every open is a deliberate call
 *   to `viewUrl` rather than a URL sitting in a page somebody can share.
 *
 * ## Credentials
 *
 * On Vercel, AWS is reached by **OIDC federation**: Vercel issues a signed token
 * per request, AWS trusts it, and the function assumes a role. No long-lived
 * access key exists to leak from an environment variable, and there is no
 * API Gateway and Lambda hop to deploy and keep alive for something the platform
 * already does. Off Vercel the default AWS chain applies, so a developer's
 * `~/.aws/credentials` or a CI role works unchanged.
 */

import {
  DeleteObjectCommand,
  PutObjectCommand,
  GetObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { and, desc, eq, lte, sql } from 'drizzle-orm';

import { db } from '@/db';
import { customers, idDocuments } from '@/db/schema';
import { canViewDocuments, type Principal } from '@/lib/roles';

export type DocumentKind = 'national_id' | 'driver_licence' | 'passport';

export const DOCUMENT_LABEL: Record<DocumentKind, string> = {
  national_id: 'ID card',
  driver_licence: 'Driving licence',
  passport: 'Passport',
};

/** How long an image is kept after the rental it was taken for closes. */
export const RETENTION_DAYS = 90;

/** Presigned URLs are short-lived; a link that outlives the screen is a leak. */
const UPLOAD_URL_TTL_SECONDS = 300;
const VIEW_URL_TTL_SECONDS = 120;

const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;

const ALLOWED_CONTENT_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

function bucket(): string | null {
  return process.env.DOCUMENTS_S3_BUCKET || null;
}

/**
 * The S3 client, built once per process.
 *
 * Returns null when no bucket is configured, which is the normal state in
 * development: the document surfaces then say uploads are not configured rather
 * than failing inside the AWS SDK with a message nobody can act on.
 */
let cached: S3Client | null | undefined;

function client(): S3Client | null {
  if (cached !== undefined) return cached;

  const region = process.env.AWS_REGION;
  if (!bucket() || !region) {
    cached = null;
    return cached;
  }

  const roleArn = process.env.DOCUMENTS_AWS_ROLE_ARN;
  if (process.env.VERCEL && roleArn) {
    // Required lazily: the module pulls in Vercel's runtime helpers, which have
    // no business being loaded by a local script or a test.
    const { awsCredentialsProvider } =
      require('@vercel/functions/oidc') as typeof import('@vercel/functions/oidc');
    cached = new S3Client({
      region,
      credentials: awsCredentialsProvider({ roleArn }),
    });
    return cached;
  }

  // Default chain: environment, shared config, or an instance role.
  cached = new S3Client({ region });
  return cached;
}

/** Whether document storage is wired at all, for a screen to say so plainly. */
export function storageConfigured(): boolean {
  return client() !== null;
}

export type StoredDocument = {
  id: number;
  customerId: number;
  customerName: string;
  kind: DocumentKind;
  numberLast4: string;
  licenceClass: string;
  issuingCountry: string;
  expiresAt: string | null;
  status: 'pending' | 'verified' | 'rejected' | 'purged';
  verifiedBy: string | null;
  verifiedAt: Date | null;
  rejectedReason: string;
  purgeAfter: string | null;
  /** Whether an image is still held. False once purged. */
  hasImage: boolean;
  createdAt: Date;
};

export async function listDocuments(
  p: Principal,
  filter: { customerId?: number; status?: string } = {},
): Promise<StoredDocument[]> {
  if (!canViewDocuments(p)) return [];

  const conditions = [eq(idDocuments.tenantId, p.tenantId)];
  if (filter.customerId !== undefined) {
    conditions.push(eq(idDocuments.customerId, filter.customerId));
  }
  if (filter.status) conditions.push(eq(idDocuments.status, filter.status));

  const rows = await db
    .select({
      id: idDocuments.id,
      customerId: idDocuments.customerId,
      customerName: customers.name,
      kind: idDocuments.kind,
      numberLast4: idDocuments.numberLast4,
      licenceClass: idDocuments.licenceClass,
      issuingCountry: idDocuments.issuingCountry,
      expiresAt: idDocuments.expiresAt,
      status: idDocuments.status,
      verifiedBy: idDocuments.verifiedBy,
      verifiedAt: idDocuments.verifiedAt,
      rejectedReason: idDocuments.rejectedReason,
      purgeAfter: idDocuments.purgeAfter,
      hasImage: sql<boolean>`${idDocuments.s3Key} is not null`,
      createdAt: idDocuments.createdAt,
    })
    .from(idDocuments)
    .innerJoin(customers, eq(customers.id, idDocuments.customerId))
    .where(and(...conditions))
    .orderBy(desc(idDocuments.createdAt));

  return rows as StoredDocument[];
}

/**
 * Where the browser should PUT an image, and the row that will describe it.
 *
 * The row is created first, `pending` and with no key, so an upload that the
 * customer abandons leaves a visible "they started and stopped" rather than
 * nothing at all — the counter can then ask. The key is derived from the row id
 * and is not guessable from the customer's details.
 */
export async function uploadTarget(
  tenantId: number,
  input: { customerId: number; kind: DocumentKind; contentType: string },
): Promise<
  | { ok: true; documentId: number; url: string; key: string; maxBytes: number }
  | { ok: false; reason: 'not-configured' | 'bad-type' | 'no-customer' }
> {
  const s3 = client();
  const name = bucket();
  if (!s3 || !name) return { ok: false, reason: 'not-configured' };
  if (!ALLOWED_CONTENT_TYPES.includes(input.contentType)) {
    return { ok: false, reason: 'bad-type' };
  }

  const [customer] = await db
    .select({ id: customers.id })
    .from(customers)
    .where(and(eq(customers.id, input.customerId), eq(customers.tenantId, tenantId)));
  if (!customer) return { ok: false, reason: 'no-customer' };

  const [row] = await db
    .insert(idDocuments)
    .values({
      tenantId,
      customerId: input.customerId,
      kind: input.kind,
      status: 'pending',
      purgeAfter: purgeDate(),
    })
    .returning({ id: idDocuments.id });

  const key = `t${tenantId}/c${input.customerId}/${input.kind}/${row.id}-${crypto.randomUUID()}`;

  const url = await getSignedUrl(
    s3,
    new PutObjectCommand({
      Bucket: name,
      Key: key,
      ContentType: input.contentType,
      // Encrypted at rest with the key the bucket's policy names. Set on the
      // request as well as on the bucket, so an object cannot land unencrypted
      // if the bucket default is ever changed.
      ServerSideEncryption: process.env.DOCUMENTS_KMS_KEY_ID ? 'aws:kms' : 'AES256',
      SSEKMSKeyId: process.env.DOCUMENTS_KMS_KEY_ID || undefined,
    }),
    { expiresIn: UPLOAD_URL_TTL_SECONDS },
  );

  await db.update(idDocuments).set({ s3Key: key }).where(eq(idDocuments.id, row.id));

  return { ok: true, documentId: row.id, url, key, maxBytes: MAX_UPLOAD_BYTES };
}

/**
 * A short-lived URL to look at one document.
 *
 * Deliberately a function call and not a field on a list: a URL that sits in
 * rendered HTML is a URL that gets pasted into a chat, and it would still work
 * there. Every view is a decision somebody made.
 */
export async function viewUrl(p: Principal, documentId: number): Promise<string | null> {
  if (!canViewDocuments(p)) return null;

  const s3 = client();
  const name = bucket();
  if (!s3 || !name) return null;

  const [row] = await db
    .select({ key: idDocuments.s3Key })
    .from(idDocuments)
    .where(and(eq(idDocuments.id, documentId), eq(idDocuments.tenantId, p.tenantId)));

  if (!row?.key) return null;

  return getSignedUrl(s3, new GetObjectCommand({ Bucket: name, Key: row.key }), {
    expiresIn: VIEW_URL_TTL_SECONDS,
  });
}

/**
 * Record the outcome of looking at a document.
 *
 * The verifier types what they read off it: the last four characters of the
 * number, the licence class, the expiry. Those are the facts the product needs
 * afterwards, and keeping only them is what lets the image be deleted on
 * schedule without losing the decision.
 */
export async function verify(
  p: Principal,
  documentId: number,
  input: {
    numberLast4?: string;
    licenceClass?: string;
    issuingCountry?: string;
    expiresAt?: string | null;
  },
): Promise<boolean> {
  if (!canViewDocuments(p)) return false;

  const updated = await db
    .update(idDocuments)
    .set({
      status: 'verified',
      verifiedBy: p.userId,
      verifiedAt: new Date(),
      rejectedReason: '',
      ...(input.numberLast4 !== undefined
        ? { numberLast4: input.numberLast4.slice(-4) }
        : {}),
      ...(input.licenceClass !== undefined ? { licenceClass: input.licenceClass } : {}),
      ...(input.issuingCountry !== undefined
        ? { issuingCountry: input.issuingCountry }
        : {}),
      ...(input.expiresAt !== undefined ? { expiresAt: input.expiresAt } : {}),
    })
    .where(and(eq(idDocuments.id, documentId), eq(idDocuments.tenantId, p.tenantId)))
    .returning({ id: idDocuments.id });

  return updated.length > 0;
}

export async function reject(
  p: Principal,
  documentId: number,
  reason: string,
): Promise<boolean> {
  if (!canViewDocuments(p)) return false;

  const updated = await db
    .update(idDocuments)
    .set({
      status: 'rejected',
      verifiedBy: p.userId,
      verifiedAt: new Date(),
      rejectedReason: reason,
      // A rejected image has no further purpose; bring its deletion forward.
      purgeAfter: new Date().toISOString().slice(0, 10),
    })
    .where(and(eq(idDocuments.id, documentId), eq(idDocuments.tenantId, p.tenantId)))
    .returning({ id: idDocuments.id });

  return updated.length > 0;
}

/**
 * Delete the images whose retention date has passed.
 *
 * Idempotent, and safe to run from a cron: it deletes the object, nulls the key
 * and marks the row `purged`, so the decision survives and the image does not.
 * The bucket's lifecycle rule does the same job independently — this exists so
 * the database agrees with the bucket rather than quietly pointing at objects
 * that are already gone.
 */
export async function purgeDue(limit = 200): Promise<{ purged: number; failed: number }> {
  const s3 = client();
  const name = bucket();
  const today = new Date().toISOString().slice(0, 10);

  const due = await db
    .select({ id: idDocuments.id, key: idDocuments.s3Key })
    .from(idDocuments)
    .where(
      and(
        lte(idDocuments.purgeAfter, today),
        sql`${idDocuments.s3Key} is not null`,
      ),
    )
    .limit(limit);

  let purged = 0;
  let failed = 0;

  for (const row of due) {
    if (s3 && name && row.key) {
      try {
        await s3.send(new DeleteObjectCommand({ Bucket: name, Key: row.key }));
      } catch (error) {
        // Leave the row alone: a key still pointing at an object is the honest
        // state, and the next run tries again.
        console.error('[documents] purge failed', row.id, error);
        failed += 1;
        continue;
      }
    }

    await db
      .update(idDocuments)
      .set({ s3Key: null, status: 'purged' })
      .where(eq(idDocuments.id, row.id));
    purged += 1;
  }

  return { purged, failed };
}

function purgeDate(): string {
  const d = new Date();
  d.setDate(d.getDate() + RETENTION_DAYS);
  return d.toISOString().slice(0, 10);
}

/** The retention horizon, so a screen can tell the customer what it is. */
export const RETENTION_NOTE = `Images are deleted ${RETENTION_DAYS} days after the rental closes.`;
