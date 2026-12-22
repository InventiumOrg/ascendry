import { getTranslations } from 'next-intl/server';
import Link from 'next/link';

import PlanRates from './PlanRates';
import { CELL, Sheet, StateMark, SUB, Th } from './sheet';
import { PublicFooter, PublicHeader, type NavItem } from './PublicChrome';
import { EnvelopeTrace } from '@/components/trace/EnvelopeTrace';

import {
  CAPACITY_BAND,
  CAPACITY_MONTHS,
  CAPACITY_TOTAL_KEYS,
  INCLUSIONS,
  NOT_CLAIMED_PRICING,
  QUESTION_KEYS,
  RATE_FIELD_KEYS,
  type Cell,
} from './pricing-data';

/**
 * The rate schedule — the second Persuade surface, and a sheet of the same set
 * as the landing record.
 *
 * The thesis: a plan is a par band. This product draws every quantity against
 * the bound it has to stay inside, so its own commercial terms are drawn that
 * way too — four stated limits per plan, and the capacity envelope on RS-03
 * showing what outgrowing one actually looks like before an invoice says it.
 * The amounts come from Clerk Billing (see ./pricing-data.ts), and NB-01
 * says so on the page rather than leaving a visitor to assume otherwise.
 *
 * The words are in `messages/*.json` under `pricing`; `pricing-data.ts` keeps
 * the structure and the keys. Three plan names stay in code because they are
 * the Clerk Billing slugs and a reader looking at either language is buying the
 * same "Growth".
 */

type Translate = Awaited<ReturnType<typeof getTranslations>>;

/** A schedule cell: a mark, an em-dash, a measure, or a labelled absence. */
function Inclusion({ cell, t }: { cell: Cell; t: Translate }) {
  switch (cell.kind) {
    case 'yes':
      return (
        <>
          <span aria-hidden="true" className="inline-block h-2 w-2 bg-gray-900 dark:bg-gray-100" />
          <span className="sr-only">{t('inclusions.included')}</span>
        </>
      );
    case 'no':
      return (
        <>
          <span aria-hidden="true" className="font-mono text-[13px] text-gray-400">
            —
          </span>
          <span className="sr-only">{t('inclusions.notIncluded')}</span>
        </>
      );
    case 'measure':
      return (
        <span className="font-mono text-[12px] tabular text-gray-900 dark:text-gray-100">
          {t(`inclusions.measures.${cell.key}`)}
        </span>
      );
    case 'absent':
      return (
        <span className="label-cap-sm text-gray-600 dark:text-gray-400">
          {t(`inclusions.measures.${cell.key}`)}
        </span>
      );
  }
}

/**
 * The signature mark earning its place on a commercial page: twelve months of
 * recorded position readings against the allowance Growth includes. The band is the
 * plan; the crossing is the month you outgrew it. Lettering is HTML laid over
 * the plot so a label never stretches with the viewBox.
 */
function CapacityRegion({ t }: { t: Translate }) {
  return (
    <div className="mx-4 mb-7 border border-gray-200 sm:mx-5 dark:border-gray-800">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 border-b border-gray-200 px-4 py-2.5 dark:border-gray-800">
        <span className="label-cap">{t('capacity.stripLeft')}</span>
        <span className="label-cap hidden sm:inline">{t('capacity.stripRight')}</span>
      </div>
      <div className="flex flex-col gap-5 px-4 py-5 lg:flex-row lg:items-start lg:gap-8">
        <div className="lg:w-[250px] lg:shrink-0">
          <span className="label-cap">{t('capacity.monthLabel')}</span>
          <b className="mt-1.5 block text-[44px] leading-none font-bold tracking-[-0.035em] tabular text-gray-900 sm:text-[54px] dark:text-white">
            {t('capacity.readingNow')}
            <i className="ml-2 font-mono text-[16px] not-italic tracking-normal text-gray-600 dark:text-gray-400">
              {t('capacity.unit')}
            </i>
          </b>
          <span className="mt-2.5 block">
            <StateMark label={t('capacity.abovePlan')} tone="breach" />
          </span>
          <span className="mt-2.5 block font-mono text-[11px] tabular text-gray-600 dark:text-gray-400">
            {t('capacity.growthIncludes', { bound: t('capacity.bound') })}
          </span>
        </div>
        <div className="min-w-0 flex-1">
          {/* The plot is inset below the labels: the breach rule is drawn
              full height, so a label sitting over it would be struck through. */}
          <div className="trace-print relative h-[188px] pt-7">
            <EnvelopeTrace
              points={CAPACITY_MONTHS}
              par={CAPACITY_BAND}
              width={760}
              height={160}
              showBreach
              title={t('capacity.traceTitle')}
            />
            <span className="label-cap-sm absolute top-0 right-0 text-error-600 dark:text-error-300">
              {t('capacity.crossing')}
            </span>
            {/* The bound that matters on this plot is the ceiling, so the
                label sits just above it rather than on the baseline. */}
            <span className="label-cap-sm absolute top-[52px] left-0 text-success-700 dark:text-success-300">
              {t('capacity.ceiling')}
            </span>
          </div>
          <div className="mt-2 flex justify-between">
            <span className="label-cap">{t('capacity.axisStart')}</span>
            <span className="label-cap">{t('capacity.axisMid')}</span>
            <span className="label-cap">{t('capacity.axisEnd')}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

export default async function PricingSchedule({ authed = false }: { authed?: boolean }) {
  const t = await getTranslations('pricing');

  const nav: NavItem[] = [
    ['#rs-01', t('nav.charges')],
    ['#rs-02', t('nav.inclusions')],
    ['#rs-03', t('nav.capacity')],
    ['#nb-01', t('nav.notClaimed')],
    ['/', t('nav.record')],
  ];

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-950">
      <PublicHeader nav={nav} navLabel={t('nav.label')} authed={authed} />

      <main className="mx-auto max-w-[1536px] space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        <Sheet id="rs-01" form={t('rates.caption')} note={t('rates.note')}>
          <PlanRates />
          <dl className="grid grid-cols-2 border-t border-gray-200 lg:grid-cols-5 dark:border-gray-800">
            {RATE_FIELD_KEYS.map((field, i) => (
              <div
                key={field}
                className={`border-r border-gray-100 px-4 py-3 even:border-r-0 last:border-r-0 sm:px-5 lg:even:border-r lg:last:border-r-0 dark:border-gray-800 ${
                  i < RATE_FIELD_KEYS.length - 1 ? 'border-b lg:border-b-0' : ''
                } ${
                  i === RATE_FIELD_KEYS.length - 1
                    ? 'col-span-2 flex items-baseline justify-between gap-4 lg:col-span-1 lg:block'
                    : ''
                }`}
              >
                <dt className="label-cap">{t(`rateFields.${field}.label`)}</dt>
                <dd
                  className={`font-mono text-[13px] tabular text-gray-900 dark:text-gray-100 ${
                    i === RATE_FIELD_KEYS.length - 1 ? 'lg:mt-1.5' : 'mt-1.5'
                  }`}
                >
                  {t(`rateFields.${field}.value`)}
                </dd>
              </div>
            ))}
          </dl>
        </Sheet>

        <Sheet id="rs-02" form={t('inclusions.caption')} note={t('inclusions.note')}>
          <div className="px-4 py-7 sm:px-5">
            <h2 className="max-w-[32ch] text-[26px] leading-[1.06] font-bold tracking-[-0.025em] text-gray-900 sm:text-[34px] dark:text-white">
              {t('inclusions.title')}
            </h2>
            <p className="mt-3 max-w-[62ch] text-[14px] leading-5 text-gray-600 dark:text-gray-400">
              {t('inclusions.body')}
            </p>
          </div>
          {/* Fixed layout: a comparison table must stay whole at 390px, so the
              columns are declared and the copy wraps inside them rather than
              the sheet growing past the screen. */}
          <table className="w-full table-fixed border-collapse">
            <caption className="sr-only">{t('inclusions.tableCaption')}</caption>
            <thead>
              <tr>
                <Th className="w-[40%] pl-4 sm:w-[34%] sm:pl-5">{t('inclusions.line')}</Th>
                {/* The plan heads wrap rather than force the table wider than
                    the viewport: at 390px the schedule stays whole. */}
                {(
                  [
                    // The plan names come from src/lib/plans.ts, which is what
                    // Clerk Billing is keyed on. This table used to carry the
                    // sibling product's names — Free, Business, Enterprise —
                    // against cards that said Starter, Growth and Fleet.
                    ['Starter', ''],
                    ['Growth', 'bg-brand-25 dark:bg-white/4'],
                    ['Fleet', ''],
                  ] as [string, string][]
                ).map(([name, tint], i) => (
                  <th
                    key={name}
                    scope="col"
                    className={`label-cap w-[20%] border-b border-gray-900 px-1.5 py-2.5 text-center font-normal tracking-[0.04em] sm:w-[22%] sm:px-2 sm:tracking-[0.17em] dark:border-gray-100 ${tint} ${
                      i === 2 ? 'pr-4 sm:pr-5' : ''
                    }`}
                  >
                    {name}
                  </th>
                ))}
              </tr>
            </thead>
            {INCLUSIONS.map((section) => (
              <tbody key={section.group}>
                <tr>
                  <th
                    scope="colgroup"
                    colSpan={4}
                    className="label-cap border-b border-gray-200 bg-gray-50 px-4 py-2 text-left font-normal sm:px-5 dark:border-gray-800 dark:bg-white/4"
                  >
                    {t(`inclusions.groups.${section.group}`)}
                  </th>
                </tr>
                {section.rows.map((row) => (
                  <tr
                    key={row.id}
                    className="transition-colors hover:bg-gray-50 dark:hover:bg-white/3"
                  >
                    <th scope="row" className={`${CELL} pl-4 text-left font-normal sm:pl-5`}>
                      <span className="block text-[14px] text-gray-900 dark:text-gray-100">
                        {t(`inclusions.rows.${row.id}.label`)}
                      </span>
                      {/* Priority step-aside: the detail leaves the phone layout but
                          never leaves the document. */}
                      <span className={`${SUB} sr-only sm:not-sr-only sm:block`}>
                        {t(`inclusions.rows.${row.id}.detail`)}
                      </span>
                    </th>
                    <td className={`${CELL} px-1.5 text-center sm:px-2`}>
                      <Inclusion cell={row.free} t={t} />
                    </td>
                    <td className={`${CELL} bg-brand-25 px-1.5 text-center sm:px-2 dark:bg-white/4`}>
                      <Inclusion cell={row.business} t={t} />
                    </td>
                    <td className={`${CELL} px-1.5 pr-4 text-center sm:px-2 sm:pr-5`}>
                      <Inclusion cell={row.enterprise} t={t} />
                    </td>
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        </Sheet>

        <Sheet id="rs-03" form={t('capacity.caption')} note={t('capacity.note')}>
          <div className="px-4 py-7 sm:px-5">
            <h2 className="max-w-[32ch] text-[26px] leading-[1.06] font-bold tracking-[-0.025em] text-gray-900 sm:text-[34px] dark:text-white">
              {t('capacity.title')}
            </h2>
            <p className="mt-3 max-w-[62ch] text-[14px] leading-5 text-gray-600 dark:text-gray-400">
              {t('capacity.body')}
            </p>
          </div>
          <CapacityRegion t={t} />
          <div className="flex flex-wrap items-end gap-x-10 gap-y-5 bg-brand-900 px-4 py-5 sm:px-5">
            {CAPACITY_TOTAL_KEYS.map((total) => (
              <div key={total}>
                <span className="label-cap !text-brand-300">
                  {t(`capacity.totals.${total}.label`)}
                </span>
                <span className="mt-1 block text-[26px] font-bold tabular tracking-[-0.02em] text-white">
                  {t(`capacity.totals.${total}.value`)}
                </span>
              </div>
            ))}
            <p className="ml-auto max-w-[36ch] text-[12px] leading-[17px] text-brand-100">
              {t('capacity.footNote')}
            </p>
          </div>
        </Sheet>

        <Sheet id="rs-04" form={t('questions.caption')} note={t('questions.note')}>
          <dl className="grid grid-cols-1 border-t border-gray-200 lg:grid-cols-2 dark:border-gray-800">
            {QUESTION_KEYS.map((question, i) => (
              <div
                key={question}
                className={`border-gray-100 px-4 py-5 sm:px-5 dark:border-gray-800 ${
                  i < QUESTION_KEYS.length - 1 ? 'border-b' : ''
                } ${i % 2 === 0 ? 'lg:border-r' : ''} ${
                  i >= QUESTION_KEYS.length - 2 ? 'lg:border-b-0' : 'lg:border-b'
                }`}
              >
                <dt className="text-[14px] font-semibold text-gray-900 dark:text-gray-100">
                  {t(`questions.items.${question}.q`)}
                </dt>
                <dd className="mt-2 max-w-[58ch] text-[14px] leading-5 text-gray-600 dark:text-gray-400">
                  {t(`questions.items.${question}.a`)}
                </dd>
              </div>
            ))}
          </dl>
        </Sheet>

        <Sheet id="nb-01" form={t('notClaimed.caption')} note={t('notClaimed.note')}>
          <div className="px-4 py-7 sm:px-5">
            <h2 className="max-w-[32ch] text-[26px] leading-[1.06] font-bold tracking-[-0.025em] text-gray-900 sm:text-[34px] dark:text-white">
              {t('notClaimed.title')}
            </h2>
            <p className="mt-3 max-w-[62ch] text-[14px] leading-5 text-gray-600 dark:text-gray-400">
              {t('notClaimed.body')}
            </p>
          </div>
          <table className="w-full border-collapse">
            <caption className="sr-only">{t('notClaimed.tableCaption')}</caption>
            <thead>
              <tr>
                <Th className="hidden pl-4 sm:table-cell sm:pl-5">
                  {t('notClaimed.columns.number')}
                </Th>
                <Th className="pl-4 sm:pl-3">{t('notClaimed.columns.subject')}</Th>
                <Th>{t('notClaimed.columns.answer')}</Th>
                <Th className="hidden pr-4 md:table-cell sm:pr-5">
                  {t('notClaimed.columns.instead')}
                </Th>
              </tr>
            </thead>
            <tbody>
              {NOT_CLAIMED_PRICING.map((claim) => (
                <tr key={claim.n} className="transition-colors hover:bg-gray-50 dark:hover:bg-white/3">
                  <td
                    className={`${CELL} hidden pl-4 font-mono text-[12px] tabular text-gray-600 sm:table-cell sm:pl-5 dark:text-gray-400`}
                  >
                    {claim.n}
                  </td>
                  <td className={`${CELL} pl-4 text-[14px] sm:pl-3`}>
                    {t(`notClaimed.rows.${claim.id}.subject`)}
                    <span className={`${SUB} md:hidden`}>
                      {t(`notClaimed.rows.${claim.id}.note`)}
                    </span>
                  </td>
                  <td className={`${CELL} label-cap-sm whitespace-nowrap text-gray-600 dark:text-gray-400`}>
                    {t(`notClaimed.rows.${claim.id}.answer`)}
                  </td>
                  <td
                    className={`${CELL} hidden pr-4 font-mono text-[12px] text-gray-600 md:table-cell sm:pr-5 dark:text-gray-400`}
                  >
                    {t(`notClaimed.rows.${claim.id}.note`)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Sheet>

        <section className="border border-gray-200 bg-brand-900 dark:border-gray-800">
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 border-b border-white/15 px-4 py-2.5 sm:px-5">
            <span className="text-theme-sm text-brand-200">{t('cta.ready')}</span>
            <span className="label-cap !text-brand-300">{t('cta.noCard')}</span>
          </div>
          <div className="flex flex-col gap-8 px-4 py-8 sm:px-5 lg:flex-row lg:items-end lg:gap-12">
            <div className="lg:flex-1">
              <h2 className="max-w-[22ch] text-[26px] leading-[1.04] font-bold tracking-[-0.03em] text-white sm:text-[34px]">
                {t('cta.title')}
              </h2>
              <p className="mt-3 max-w-[58ch] text-[14px] leading-5 text-brand-100">
                {t('cta.body')}
              </p>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row lg:shrink-0">
              {/*
                The slugs are the Clerk plan slugs, not words. These two said
                `plan=free` and `plan=enterprise`, which name nothing: the plans
                are starter, growth and fleet, and a sign-up link carrying a
                plan nobody can buy lands the reader on a choice that is not
                there.
              */}
              <Link
                href="/sign-up?plan=starter"
                className="flex h-12 items-center justify-center rounded-sm bg-gray-50 px-7 text-[14px] font-semibold text-brand-900 transition-colors hover:bg-white"
              >
                {t('cta.startStarter')}
              </Link>
              <Link
                href="/sign-up?plan=fleet"
                className="flex h-12 items-center justify-center rounded-sm border border-white/30 px-6 text-[14px] font-semibold text-white transition-colors hover:bg-white/10"
              >
                {t('cta.startFleet')}
              </Link>
            </div>
          </div>
        </section>
      </main>

      <PublicFooter formIndex={t('footer.index')} note={t('footer.note')} authed={authed} />
    </div>
  );
}
