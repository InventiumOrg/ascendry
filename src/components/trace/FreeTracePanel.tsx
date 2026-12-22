import { useTranslations } from 'next-intl';

import { Empty, Panel } from '@/components/common/Panel';
import { EnvelopeTrace, RowTrace } from '@/components/trace/EnvelopeTrace';
import { SAMPLE_HOUR, type FreeTrace } from '@/server/capacity';

/**
 * The signature mark, at the top of a reading screen.
 *
 * Machines free to rent, day by day, drawn against the par the station needs to
 * hold in order to say yes to the next walk-up. The whole thesis of this
 * interface is in this one panel: the figure and the level it is measured
 * against appear in the same mark, so the reader cannot supply a flattering
 * denominator of their own.
 *
 * It prints its own method and its window, and it says "no par set" rather than
 * drawing a band where history is too thin to support one. A fleet sitting far
 * above its par is not a drawing error — it is the finding, and tuning the band
 * to make the chart look dramatic would be inventing a problem.
 *
 * The method sentence is `admin.trace.freeNote`, not `FREE_METHOD`: that
 * constant is also the `method` field of the capacity API's JSON, which is a
 * contract with whoever reads it rather than a string to translate.
 */
export function FreeTracePanel({ traces, days }: { traces: FreeTrace[]; days: number }) {
  const t = useTranslations('admin.trace');

  if (traces.length === 0) {
    return (
      <Panel title={t('freeTitle')}>
        <Empty what={t('freeEmptyWhat')} how={t('freeEmptyHow')} />
      </Panel>
    );
  }

  // The tenant-wide trace when there is more than one station, otherwise the
  // only station's. `freeOverTime` puts the summed trace first in that case.
  const [lead, ...rest] = traces;
  const latest = lead.points[lead.points.length - 1]?.v ?? 0;
  const belowPar = lead.par !== null && latest < lead.par.min;

  return (
    <Panel title={t('freeTitle')} note={t('freeNote', { hour: SAMPLE_HOUR, days })}>
      <div className="flex flex-wrap items-start gap-6">
        <div>
          <p className="label-cap">{lead.stationName}</p>
          <p
            className={`mt-0.5 text-title-md font-bold leading-none tracking-tight tabular ${
              belowPar ? 'text-error-600 dark:text-error-400' : 'text-gray-900 dark:text-white'
            }`}
          >
            {latest}
          </p>
          <p className="mt-1 text-theme-xs text-gray-600 dark:text-gray-400">
            {t('ofFleet', { fleet: lead.fleet })}
            <br />
            {lead.par === null ? (
              <span className="label-cap">{t('noPar')}</span>
            ) : (
              t('againstPar', {
                par:
                  lead.par.max === lead.par.min
                    ? `${lead.par.min}`
                    : `${lead.par.min}–${lead.par.max}`,
              })
            )}
          </p>
        </div>

        <div className="min-w-0 flex-1">
          <EnvelopeTrace
            points={lead.points}
            par={lead.par ?? undefined}
            // More machines free than par is the healthy state, not a crossing.
            breachWhen="below"
            height={150}
            breachLabel={t('belowPar')}
            title={t('freeAlt', {
              station: lead.stationName,
              days,
              par: lead.par ? `${lead.par.min}–${lead.par.max}` : t('freeAltNoPar'),
              latest,
              fleet: lead.fleet,
            })}
            className="w-full"
          />
        </div>
      </div>

      {rest.length > 0 && (
        <table className="mt-5 min-w-full tabular">
          <thead className="border-b border-gray-200 dark:border-gray-800">
            <tr className="text-left text-theme-xs font-medium text-gray-500 dark:text-gray-400">
              <th className="pb-2 font-normal">{t('colStation')}</th>
              <th className="pb-2 text-right font-normal">{t('colFree')}</th>
              <th className="pb-2 text-right font-normal">{t('colFleet')}</th>
              <th className="pb-2 text-right font-normal">{t('colPar')}</th>
              <th className="pb-2 pl-4 font-normal">{t('colLastDays', { days })}</th>
            </tr>
          </thead>
          <tbody>
            {rest.map((trace) => {
              const now = trace.points[trace.points.length - 1]?.v ?? 0;
              const under = trace.par !== null && now < trace.par.min;
              return (
                <tr
                  key={trace.stationId ?? trace.stationName}
                  className="border-b border-gray-100 last:border-0 dark:border-gray-800/60"
                >
                  <td className="py-2 text-sm text-gray-800 dark:text-gray-200">
                    {trace.stationName}
                  </td>
                  <td
                    className={`py-2 text-right font-mono text-sm ${
                      under
                        ? 'text-error-600 dark:text-error-400'
                        : 'text-gray-900 dark:text-white'
                    }`}
                  >
                    {now}
                  </td>
                  <td className="py-2 text-right font-mono text-sm text-gray-500 dark:text-gray-400">
                    {trace.fleet}
                  </td>
                  <td className="py-2 text-right font-mono text-sm text-gray-500 dark:text-gray-400">
                    {trace.par === null ? '—' : `${trace.par.min}–${trace.par.max}`}
                  </td>
                  <td className="py-2 pl-4">
                    <RowTrace
                      points={trace.points}
                      par={trace.par ?? undefined}
                      breachWhen="below"
                      title={t('rowAlt', {
                        station: trace.stationName,
                        free: now,
                        fleet: trace.fleet,
                        days,
                      })}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </Panel>
  );
}

export default FreeTracePanel;
