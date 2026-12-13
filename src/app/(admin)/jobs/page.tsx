import Link from 'next/link';
import type { Metadata } from 'next';

import { ActionForm, Field, Submit, inputClass } from '@/components/common/ActionForm';
import { Money } from '@/components/common/Money';
import { Empty, Panel, Readout } from '@/components/common/Panel';
import { JobStatusChip } from '@/components/common/StatusChip';
import { When, describeGap } from '@/components/common/When';
import { advanceJob, assignJob } from '@/app/actions/fleet';
import { requireScreenPrincipal } from '@/lib/data-server';
import { canWrite } from '@/lib/roles';
import { couriers, listJobs } from '@/server/jobs';

export const metadata: Metadata = {
  title: 'Delivery jobs · Ascendry',
  description: 'Deliveries and collections, and who is riding each one.',
};

/**
 * The jobs board.
 *
 * A courier signed in here sees only their own jobs — enforced in the query, not
 * by hiding rows — so this one screen serves the dispatcher and the rider
 * without a second route. The unassigned count sits first because an unassigned
 * job with a window closing is the only thing on this page that is actively
 * going wrong.
 */
export default async function JobsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const principal = await requireScreenPrincipal();
  const params = await searchParams;

  const [jobs, riders] = await Promise.all([
    listJobs(principal, {
      status: params.status as
        | 'unassigned'
        | 'assigned'
        | 'en_route'
        | 'done'
        | 'failed'
        | undefined,
    }),
    couriers(principal),
  ]);

  const now = new Date();
  const dispatcher = canWrite(principal);
  const open = jobs.filter((job) => !['done', 'failed'].includes(job.status));
  const unassigned = jobs.filter((job) => job.status === 'unassigned');
  const closing = open.filter((job) => job.windowEnd < now);

  const TABS = [
    { key: '', label: 'All' },
    { key: 'unassigned', label: 'Nobody assigned' },
    { key: 'assigned', label: 'Assigned' },
    { key: 'en_route', label: 'On the way' },
    { key: 'done', label: 'Done' },
  ] as const;

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-title-sm font-semibold text-gray-900 dark:text-gray-100">
            Delivery jobs
          </h1>
          <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
            {principal.role === 'courier'
              ? 'Only the jobs assigned to you — the query is scoped, so there is nothing else to see.'
              : 'A delivery takes a machine to a customer; a collection brings one back.'}
          </p>
        </div>
        <nav className="flex flex-wrap gap-1.5">
          {TABS.map((tab) => {
            const active = (params.status ?? '') === tab.key;
            return (
              <Link
                key={tab.key || 'all'}
                href={tab.key ? `/jobs?status=${tab.key}` : '/jobs'}
                aria-current={active ? 'page' : undefined}
                className={`label-cap-sm border px-3 py-1.5 font-medium ${
                  active
                    ? 'border-brand-500 bg-brand-500 text-white'
                    : 'border-gray-300 text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/5'
                }`}
              >
                {tab.label}
              </Link>
            );
          })}
        </nav>
      </header>

      {principal.role !== 'courier' && (
        <Panel title="The board">
          <div className="grid grid-cols-2 gap-6 sm:grid-cols-4">
            <Readout
              label="Nobody assigned"
              value={unassigned.length}
              against={`of ${open.length} open jobs`}
              state={unassigned.length === 0 ? 'good' : 'breach'}
            />
            <Readout
              label="Window already closed"
              value={closing.length}
              against="the customer is waiting"
              state={closing.length === 0 ? 'good' : 'breach'}
            />
            <Readout
              label="Riders"
              value={riders.length}
              against={riders.length === 0 ? 'nobody to assign to' : 'available to assign'}
              state={riders.length === 0 ? 'warn' : 'neutral'}
            />
            <Readout
              label="Fees on open jobs"
              value={<Money cents={open.reduce((sum, job) => sum + job.feeCents, 0)} short />}
              against="charged to the rentals"
            />
          </div>
        </Panel>
      )}

      <Panel flush>
        {jobs.length === 0 ? (
          <Empty
            what={
              principal.role === 'courier'
                ? 'Nothing assigned to you.'
                : 'No jobs match.'
            }
            how={
              principal.role === 'partner'
                ? 'Partners do not see delivery jobs — these are the operator’s own riders.'
                : 'A job is created when a booking asks for delivery, or for collection on return.'
            }
          />
        ) : (
          <ul className="divide-y divide-gray-100 dark:divide-gray-800/60">
            {jobs.map((job) => {
              const gap = describeGap(now, job.windowEnd);
              const live = !['done', 'failed'].includes(job.status);
              return (
                <li key={job.id} className="px-5 py-4">
                  <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="label-cap-sm font-medium text-gray-900 dark:text-white">
                          {job.kind === 'delivery' ? 'Deliver' : 'Collect'}
                        </span>
                        <JobStatusChip status={job.status} />
                        <Link
                          href={`/rentals/${job.rentalId}`}
                          className="font-mono text-theme-xs text-brand-600 hover:underline dark:text-brand-300"
                        >
                          {job.reference}
                        </Link>
                      </div>
                      <p className="mt-1 text-theme-sm text-gray-900 dark:text-white">
                        {[job.address, job.ward, job.district, job.city]
                          .filter(Boolean)
                          .join(', ') || 'No address on the job'}
                      </p>
                      <p className="mt-0.5 text-theme-xs text-gray-600 dark:text-gray-400">
                        {job.plate ?? job.vehicleTypeName} · {job.customerName}{' '}
                        <a
                          href={`tel:${job.customerPhone}`}
                          className="font-mono text-brand-600 hover:underline dark:text-brand-300"
                        >
                          {job.customerPhone}
                        </a>
                        {' · from '}
                        {job.stationName}
                      </p>
                      <p className="mt-1 font-mono text-[11px] text-gray-500 tabular dark:text-gray-400">
                        <When at={job.windowStart} />–<When at={job.windowEnd} />
                        {live && (
                          <span
                            className={
                              gap.late
                                ? ' font-semibold text-error-600 dark:text-error-300'
                                : ''
                            }
                          >
                            {' · '}
                            {gap.late ? `${gap.text} past the window` : `${gap.text} left`}
                          </span>
                        )}
                        {job.completedAt && (
                          <>
                            {' · done '}
                            <When at={job.completedAt} />
                          </>
                        )}
                        {job.feeCents > 0 && (
                          <>
                            {' · fee '}
                            <Money cents={job.feeCents} />
                          </>
                        )}
                        {job.courierName && ` · ${job.courierName}`}
                      </p>
                      {job.note && (
                        <p className="mt-1 max-w-prose text-theme-xs text-gray-600 dark:text-gray-400">
                          {job.note}
                        </p>
                      )}
                    </div>

                    <div className="flex shrink-0 flex-col items-end gap-2">
                      {dispatcher && job.status === 'unassigned' && riders.length > 0 && (
                        <ActionForm action={assignJob}>
                          <input type="hidden" name="jobId" value={job.id} />
                          <div className="flex items-end gap-2">
                            <Field label="Assign to" className="w-40">
                              <select name="membershipId" className={inputClass} required>
                                <option value="">Choose a rider</option>
                                {riders.map((rider) => (
                                  <option key={rider.id} value={rider.id}>
                                    {rider.displayName || `Rider #${rider.id}`}
                                    {rider.openJobs > 0 && ` · ${rider.openJobs} open`}
                                  </option>
                                ))}
                              </select>
                            </Field>
                            <Submit tone="quiet" busy="Assigning…">
                              Assign
                            </Submit>
                          </div>
                        </ActionForm>
                      )}

                      {live && job.status !== 'unassigned' && (
                        <div className="flex gap-2">
                          {job.status === 'assigned' && (
                            <ActionForm action={advanceJob}>
                              <input type="hidden" name="jobId" value={job.id} />
                              <input type="hidden" name="status" value="en_route" />
                              <Submit tone="quiet" busy="Starting…">
                                On the way
                              </Submit>
                            </ActionForm>
                          )}
                          <ActionForm action={advanceJob}>
                            <input type="hidden" name="jobId" value={job.id} />
                            <input type="hidden" name="status" value="done" />
                            <Submit busy="Closing…">Done</Submit>
                          </ActionForm>
                          <ActionForm action={advanceJob}>
                            <input type="hidden" name="jobId" value={job.id} />
                            <input type="hidden" name="status" value="failed" />
                            <Submit
                              tone="danger"
                              busy="Recording…"
                              confirm="Mark this job as failed? The rental still stands — somebody will have to deal with it."
                            >
                              Failed
                            </Submit>
                          </ActionForm>
                        </div>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
    </div>
  );
}
