import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';

import { ActionForm, Field, Submit, inputClass } from '@/components/common/ActionForm';
import { Money } from '@/components/common/Money';
import { Empty, Panel, Readout } from '@/components/common/Panel';
import { DocumentStatusChip, RentalStatusChip } from '@/components/common/StatusChip';
import { When } from '@/components/common/When';
import { decideDocument } from '@/app/actions/fleet';
import { requireScreenPrincipal } from '@/lib/data-server';
import { canViewDocuments } from '@/lib/roles';
import { getCustomer, licenceStanding } from '@/server/customers';
import { RETENTION_NOTE, listDocuments } from '@/server/documents';
import { listRentals } from '@/server/rentals';

export const metadata: Metadata = { title: 'Customer · Ascendry' };

/**
 * One customer's history, and their documents if your role may see them.
 *
 * Document numbers are not here to be read: only the last four digits are ever
 * stored, so this screen cannot show a full ID number even to an admin. The
 * image, where one exists, is reached through a short-lived signed URL fetched
 * on demand — never embedded in the page, so a screenshot of this screen leaks
 * nothing.
 */
export default async function CustomerPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const principal = await requireScreenPrincipal();
  const { id } = await params;
  const customerId = Number(id);
  if (!Number.isFinite(customerId)) notFound();

  const customer = await getCustomer(principal, customerId);
  if (!customer) notFound();

  const maySee = canViewDocuments(principal);
  const [rentals, documents, standing] = await Promise.all([
    listRentals(principal, { customerId, limit: 100 }),
    maySee ? listDocuments(principal, { customerId }) : Promise.resolve([]),
    licenceStanding(principal, customerId),
  ]);

  const returned = rentals.filter((r) => r.status === 'returned');
  const spent = returned.reduce(
    (sum, r) => sum + r.priceCents + r.deliveryFeeCents + r.lateFeeCents,
    0,
  );
  const late = returned.filter((r) => r.lateFeeCents > 0).length;
  const noShows = rentals.filter((r) => r.status === 'no_show').length;
  const owing = rentals.reduce((sum, r) => {
    const due = r.priceCents + r.deliveryFeeCents + r.lateFeeCents - r.takenCents;
    return due > 0 && !['declined', 'cancelled'].includes(r.status) ? sum + due : sum;
  }, 0);

  return (
    <div className="space-y-5">
      <header>
        <nav className="label-cap">
          <Link href="/customers" className="hover:underline">
            Customers
          </Link>
        </nav>
        <h1 className="mt-1 text-title-sm font-semibold text-gray-900 dark:text-gray-100">
          {customer.name || 'No name given'}
        </h1>
        <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
          <a
            href={`tel:${customer.phone}`}
            className="font-mono text-brand-600 hover:underline dark:text-brand-300"
          >
            {customer.phone}
          </a>
          {customer.email && ` · ${customer.email}`}
          {' · '}
          {customer.clerkUserId ? 'has an account' : 'guest, no account'}
          {' · first seen '}
          <When at={customer.createdAt} mode="date" />
        </p>
      </header>

      <Panel title="History">
        <div className="grid grid-cols-2 gap-6 sm:grid-cols-3 lg:grid-cols-5">
          <Readout
            label="Rentals"
            value={rentals.length}
            against={`${returned.length} returned`}
          />
          <Readout
            label="Spent"
            value={<Money cents={spent} short />}
            against="returned rentals, all in"
          />
          <Readout
            label="Came back late"
            value={late}
            against={returned.length === 0 ? 'no returns yet' : `of ${returned.length} returns`}
            state={late === 0 ? 'good' : late > returned.length / 3 ? 'breach' : 'warn'}
          />
          <Readout
            label="No-shows"
            value={noShows}
            against="booked and never arrived"
            state={noShows === 0 ? 'good' : 'warn'}
          />
          <Readout
            label="Owing"
            value={<Money cents={owing} short />}
            against={owing === 0 ? 'nothing outstanding' : 'across open rentals'}
            state={owing === 0 ? 'good' : 'warn'}
          />
        </div>
      </Panel>

      <div className="grid gap-5 lg:grid-cols-3">
        <Panel title="Rentals" className="lg:col-span-2" flush>
          {rentals.length === 0 ? (
            <Empty
              what="No rentals."
              how="This record exists because somebody started a booking — it may not have been completed."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full tabular">
                <thead className="border-b border-gray-200 dark:border-gray-800">
                  <tr className="text-left text-theme-xs font-medium text-gray-500 dark:text-gray-400">
                    <th className="px-5 py-2.5 font-normal">Reference</th>
                    <th className="px-5 py-2.5 font-normal">Machine</th>
                    <th className="px-5 py-2.5 font-normal">From</th>
                    <th className="px-5 py-2.5 font-normal">State</th>
                    <th className="px-5 py-2.5 text-right font-normal">Paid</th>
                  </tr>
                </thead>
                <tbody>
                  {rentals.map((rental) => (
                    <tr
                      key={rental.id}
                      className="border-b border-gray-100 last:border-0 dark:border-gray-800/60"
                    >
                      <td className="px-5 py-2.5 text-theme-sm">
                        <Link
                          href={`/rentals/${rental.id}`}
                          className="font-mono font-medium text-brand-600 hover:underline dark:text-brand-300"
                        >
                          {rental.reference}
                        </Link>
                      </td>
                      <td className="px-5 py-2.5 text-theme-sm">
                        {rental.plate ?? rental.vehicleTypeName}
                      </td>
                      <td className="px-5 py-2.5 text-theme-xs">
                        <When at={rental.startAt} mode="date" />
                      </td>
                      <td className="px-5 py-2.5">
                        <RentalStatusChip status={rental.status} />
                      </td>
                      <td className="px-5 py-2.5 text-right font-mono text-theme-xs">
                        <Money cents={rental.takenCents} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        <div className="space-y-5">
          <Panel title="Licence">
            <p
              className={`text-theme-sm ${
                standing.standing === 'ok'
                  ? 'text-success-700 dark:text-success-300'
                  : standing.standing === 'unknown'
                    ? 'text-gray-700 dark:text-gray-300'
                    : 'text-error-600 dark:text-error-300'
              }`}
            >
              {standing.detail}
            </p>
          </Panel>

          {maySee && (
            <Panel title="Documents" note={RETENTION_NOTE}>
              {documents.length === 0 ? (
                <Empty
                  what="Nothing uploaded."
                  how="The counter flow checks paper instead, so this is empty for anyone who has only rented in person."
                />
              ) : (
                <ul className="space-y-4">
                  {documents.map((document) => (
                    <li
                      key={document.id}
                      className="border-b border-gray-100 pb-4 last:border-0 last:pb-0 dark:border-gray-800/60"
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-theme-sm font-medium text-gray-900 dark:text-white">
                          {document.kind.replace('_', ' ')}
                        </span>
                        <DocumentStatusChip status={document.status} />
                      </div>
                      <p className="mt-0.5 font-mono text-[11px] text-gray-500 tabular dark:text-gray-400">
                        {document.numberLast4
                          ? `···· ${document.numberLast4}`
                          : 'no number recorded'}
                        {document.licenceClass && ` · class ${document.licenceClass}`}
                        {document.issuingCountry && ` · ${document.issuingCountry}`}
                        {document.expiresAt && ` · expires ${document.expiresAt}`}
                      </p>
                      <p className="mt-0.5 font-mono text-[11px] text-gray-500 dark:text-gray-400">
                        uploaded <When at={document.createdAt} mode="date" />
                        {document.hasImage ? (
                          <>
                            {' · image held'}
                            {document.purgeAfter && ` until ${document.purgeAfter}`}
                          </>
                        ) : (
                          ' · image deleted'
                        )}
                      </p>
                      {document.rejectedReason && (
                        <p className="mt-1 text-theme-xs text-error-600 dark:text-error-300">
                          Rejected: {document.rejectedReason}
                        </p>
                      )}

                      {document.status === 'pending' && (
                        <div className="mt-3 space-y-3">
                          {document.hasImage && (
                            <a
                              href={`/api/v1/documents/${document.id}/view`}
                              target="_blank"
                              rel="noreferrer"
                              className="label-cap-sm inline-block border border-gray-300 px-3 py-2 font-medium hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-white/5"
                            >
                              Open the image
                            </a>
                          )}
                          <ActionForm action={decideDocument}>
                            <input type="hidden" name="documentId" value={document.id} />
                            <input type="hidden" name="outcome" value="verified" />
                            <div className="grid grid-cols-2 gap-2">
                              <Field label="Last 4">
                                <input
                                  type="text"
                                  name="numberLast4"
                                  maxLength={4}
                                  className={inputClass}
                                />
                              </Field>
                              <Field label="Class">
                                <input
                                  type="text"
                                  name="licenceClass"
                                  className={inputClass}
                                  placeholder="A1"
                                />
                              </Field>
                              <Field label="Country">
                                <input
                                  type="text"
                                  name="issuingCountry"
                                  className={inputClass}
                                  placeholder="Vietnam"
                                />
                              </Field>
                              <Field label="Expires">
                                <input type="date" name="expiresAt" className={inputClass} />
                              </Field>
                            </div>
                            <div className="mt-3">
                              <Submit busy="Recording…">Verify</Submit>
                            </div>
                          </ActionForm>
                          <ActionForm action={decideDocument}>
                            <input type="hidden" name="documentId" value={document.id} />
                            <input type="hidden" name="outcome" value="rejected" />
                            <Field label="Or reject, saying why">
                              <input
                                type="text"
                                name="reason"
                                className={inputClass}
                                placeholder="Photograph is unreadable"
                              />
                            </Field>
                            <div className="mt-2">
                              <Submit tone="danger" busy="Rejecting…">
                                Reject
                              </Submit>
                            </div>
                          </ActionForm>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          )}
        </div>
      </div>
    </div>
  );
}
