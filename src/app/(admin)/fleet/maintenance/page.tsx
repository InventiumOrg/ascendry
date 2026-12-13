import Link from 'next/link';
import type { Metadata } from 'next';

import { ActionForm, Field, Submit, inputClass } from '@/components/common/ActionForm';
import { Money } from '@/components/common/Money';
import { Empty, Panel, Readout } from '@/components/common/Panel';
import { When } from '@/components/common/When';
import { closeJob } from '@/app/actions/fleet';
import { requireScreenPrincipal } from '@/lib/data-server';
import { canWrite } from '@/lib/roles';
import { downtime } from '@/server/capacity';
import { listMaintenance } from '@/server/vehicles';

export const metadata: Metadata = {
  title: 'Maintenance · Ascendry',
  description: 'What is off the road, what is due, and whose papers lapse next.',
};

const REASON_WORD: Record<string, string> = {
  'open-job': 'Off the road now',
  'due-by-date': 'Service due by date',
  'due-by-distance': 'Service due by distance',
  registration: 'Registration',
  insurance: 'Insurance',
};

/**
 * Downtime, including the downtime that has not happened yet.
 *
 * Papers are on this list beside broken brakes, which looks odd until you have
 * lost a weekend to a registration that lapsed on the Friday. Both are the same
 * fact to an operator: a machine that cannot legally or safely earn.
 */
export default async function MaintenancePage({
  searchParams,
}: {
  searchParams: Promise<{ show?: string }>;
}) {
  const principal = await requireScreenPrincipal();
  const params = await searchParams;
  const closed = params.show === 'closed';

  const [jobs, report] = await Promise.all([
    listMaintenance(principal, closed ? {} : { open: true }),
    downtime(principal),
  ]);

  const shown = closed ? jobs.filter((job) => job.closedAt !== null) : jobs;
  const writes = canWrite(principal);
  const papers = report.items.filter(
    (item) => item.reason === 'registration' || item.reason === 'insurance',
  );
  const due = report.items.filter(
    (item) => item.reason === 'due-by-date' || item.reason === 'due-by-distance',
  );

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-title-sm font-semibold text-gray-900 dark:text-gray-100">
            Maintenance
          </h1>
          <p className="mt-1 max-w-prose text-sm text-gray-600 dark:text-gray-400">
            A machine comes back on the road when its last open job closes — not
            when the first one does.
          </p>
        </div>
        <nav className="flex gap-1.5">
          {(
            [
              { key: 'open', label: 'Open' },
              { key: 'closed', label: 'Closed' },
            ] as const
          ).map((option) => (
            <Link
              key={option.key}
              href={`/fleet/maintenance?show=${option.key}`}
              aria-current={(option.key === 'closed') === closed ? 'page' : undefined}
              className={`label-cap-sm border px-3 py-2 font-medium ${
                (option.key === 'closed') === closed
                  ? 'border-brand-500 bg-brand-500 text-white'
                  : 'border-gray-300 text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/5'
              }`}
            >
              {option.label}
            </Link>
          ))}
        </nav>
      </header>

      <Panel title="Downtime">
        <div className="grid grid-cols-2 gap-6 sm:grid-cols-4">
          <Readout
            label="Off the road now"
            value={report.outOfPlayNow}
            against={`${report.outOfPlayPct}% of ${report.fleet} machines`}
            state={report.outOfPlayPct > 15 ? 'breach' : report.outOfPlayPct > 8 ? 'warn' : 'good'}
          />
          <Readout
            label="Service due"
            value={due.length}
            against="by date or by distance"
            state={due.length === 0 ? 'good' : 'warn'}
          />
          <Readout
            label="Papers lapsing"
            value={papers.length}
            against="within 30 days"
            state={papers.length === 0 ? 'good' : 'warn'}
          />
          <Readout
            label="Open jobs"
            value={jobs.filter((job) => job.closedAt === null).length}
            against="across the fleet"
          />
        </div>
      </Panel>

      <Panel
        title={closed ? 'Closed jobs' : 'Open jobs'}
        note={
          closed
            ? 'What was done, and what it cost.'
            : 'A job with no start date is scheduled; one that has started is holding its machine off the road.'
        }
        flush
      >
        {shown.length === 0 ? (
          <Empty
            what={closed ? 'Nothing has been closed yet.' : 'No job is open.'}
            how={
              closed
                ? 'Jobs appear here once a mechanic closes them with a cost.'
                : 'Open one from a machine’s own page, or from the list below as something falls due.'
            }
          />
        ) : (
          <ul className="divide-y divide-gray-100 dark:divide-gray-800/60">
            {shown.map((job) => (
              <li key={job.id} className="px-5 py-4">
                <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
                  <div className="min-w-0">
                    <p className="text-theme-sm">
                      <Link
                        href={`/fleet/${job.vehicleId}`}
                        className="font-medium text-brand-600 hover:underline dark:text-brand-300"
                      >
                        {job.plate ?? `${job.typeName} #${job.vehicleId}`}
                      </Link>
                      <span className="ml-2 text-gray-600 dark:text-gray-400">
                        {job.typeName} · {job.stationName}
                      </span>
                    </p>
                    <p className="mt-1 text-theme-sm text-gray-900 dark:text-white">
                      <span className="label-cap mr-2">{job.kind}</span>
                      {job.reason || <span className="text-gray-400">no reason recorded</span>}
                    </p>
                    <p className="mt-1 font-mono text-[11px] text-gray-500 tabular dark:text-gray-400">
                      {job.openedAt ? (
                        <>
                          off the road since <When at={job.openedAt} />
                        </>
                      ) : (
                        'scheduled, not started'
                      )}
                      {job.dueAt && (
                        <>
                          {' · due '}
                          <When at={job.dueAt} mode="date" />
                        </>
                      )}
                      {job.dueOdometerKm !== null && (
                        <>
                          {' · due at '}
                          {job.dueOdometerKm.toLocaleString('en-GB')} km, now{' '}
                          {job.odometerKm.toLocaleString('en-GB')} km
                        </>
                      )}
                      {job.closedAt && (
                        <>
                          {' · closed '}
                          <When at={job.closedAt} mode="date" /> · <Money cents={job.costCents} />
                        </>
                      )}
                    </p>
                    {job.note && (
                      <p className="mt-1.5 max-w-prose text-theme-xs text-gray-600 dark:text-gray-400">
                        {job.note}
                      </p>
                    )}
                  </div>

                  {writes && job.closedAt === null && (
                    <ActionForm action={closeJob} className="shrink-0">
                      <input type="hidden" name="jobId" value={job.id} />
                      <div className="flex flex-wrap items-end gap-2">
                        <Field label="Cost (USD)" className="w-28">
                          <input
                            type="number"
                            name="costUsd"
                            min={0}
                            step="0.01"
                            className={inputClass}
                          />
                        </Field>
                        <Field label="Note" className="w-44">
                          <input type="text" name="note" className={inputClass} />
                        </Field>
                        <Submit tone="quiet" busy="Closing…">
                          Close
                        </Submit>
                      </div>
                    </ActionForm>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel
        title="Due, and about to be"
        note="Thirty days ahead. A list of everything expiring this year is a list nobody reads."
        flush
      >
        {report.items.length === 0 ? (
          <Empty
            what="Nothing is due in the next thirty days."
            how="Service intervals, registration and insurance dates all feed this list."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full tabular">
              <thead className="border-b border-gray-200 dark:border-gray-800">
                <tr className="text-left text-theme-xs font-medium text-gray-500 dark:text-gray-400">
                  <th className="px-5 py-2.5 font-normal">Machine</th>
                  <th className="px-5 py-2.5 font-normal">Station</th>
                  <th className="px-5 py-2.5 font-normal">Why</th>
                  <th className="px-5 py-2.5 font-normal">Detail</th>
                  <th className="px-5 py-2.5 font-normal">When</th>
                </tr>
              </thead>
              <tbody>
                {report.items.map((item) => (
                  <tr
                    key={`${item.vehicleId}-${item.reason}`}
                    className="border-b border-gray-100 last:border-0 dark:border-gray-800/60"
                  >
                    <td className="px-5 py-2.5 text-theme-sm">
                      <Link
                        href={`/fleet/${item.vehicleId}`}
                        className="font-medium text-brand-600 hover:underline dark:text-brand-300"
                      >
                        {item.plate ?? `${item.typeName} #${item.vehicleId}`}
                      </Link>
                    </td>
                    <td className="px-5 py-2.5 text-theme-xs text-gray-600 dark:text-gray-400">
                      {item.stationName}
                    </td>
                    <td className="px-5 py-2.5 text-theme-xs text-gray-700 dark:text-gray-300">
                      {REASON_WORD[item.reason] ?? item.reason}
                    </td>
                    <td className="px-5 py-2.5 text-theme-xs text-gray-600 dark:text-gray-400">
                      {item.detail}
                    </td>
                    <td className="px-5 py-2.5 font-mono text-theme-xs">
                      {item.dueAt ? (
                        <When at={item.dueAt} mode="date" />
                      ) : (
                        <span className="text-error-600 dark:text-error-300">now</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}
