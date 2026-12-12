/**
 * The screens' seam to the customers domain.
 *
 * Re-exported rather than wrapped: there is nothing to translate today, because
 * `src/server` already answers in the shape the screens read. The module still
 * exists on purpose — it is the single import every surface uses, so splitting
 * customers back out into its own service is a change to this file and to nothing
 * that renders.
 */

import 'server-only';

export * from '@/server/customers';
