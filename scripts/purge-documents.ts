/**
 * Delete the identity-document images whose retention window has closed.
 *
 * Run on a schedule — a Vercel cron, or whatever the deployment has. S3
 * lifecycle rules should be configured to do the same thing independently, and
 * the duplication is deliberate: a lifecycle rule nobody checks and a script
 * nobody schedules fail in different ways, and somebody's ID card outliving its
 * purpose is the kind of failure that does not announce itself.
 *
 * It deletes the object and marks the row `purged`. The row stays, because the
 * fact that a document was held and verified is part of a rental's history; the
 * image is what must not survive.
 */

import '../src/db/load-env';

import { purgeDue, RETENTION_DAYS, storageConfigured } from '../src/server/documents';

async function main() {
  if (!storageConfigured()) {
    console.log(
      'No document storage is configured on this deployment, so there is nothing holding an image to purge.',
    );
    return;
  }

  const limit = Number(process.argv[2]) || 200;
  const { purged, failed } = await purgeDue(limit);

  console.log(
    `retention is ${RETENTION_DAYS} days — purged ${purged}, failed ${failed}` +
      (purged === limit
        ? `\nhit the batch limit of ${limit}; run it again until it reports fewer.`
        : ''),
  );

  // A failure is not fatal — the next run tries again — but it must not be
  // silent, or a bucket keeps images nobody meant to keep.
  if (failed > 0) process.exitCode = 1;
}

main().then(
  () => process.exit(process.exitCode ?? 0),
  (error) => {
    console.error(error);
    process.exit(1);
  },
);
