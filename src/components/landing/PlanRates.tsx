'use client';

import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useState } from 'react';

import { type Currency } from '@/lib/currency';
import { configuredRateSync } from '@/lib/exchange-rate';

import { LIMIT_KEYS, PLANS, type Plan } from './pricing-data';

/**
 * The schedule of charges: three plans as three columns of one sheet.
 *
 * Not three cards. A rate schedule is one document — the columns are divided
 * by the same hairline that divides every other field strip in this record
 * set, and the chosen plan is the heavy mass, inverted to a filled indigo field
 * exactly as the totals bars are. Nothing is scaled up, badged, or lifted on a
 * shadow to mark it.
 *
 * Enterprise carries no amount, so its figure slot holds an em-dash and says
 * why in the same tracked caps every other absence on this surface uses. The
 * sheet does not derive a price to fill the column.
 *
 * This is a Client Component and reads its words through `useTranslations`,
 * which works because the page is wrapped in a `LocaleBoundary` — the same
 * provider the storefront chrome puts above its own client parts.
 */

type Period = 'monthly' | 'yearly';

/**
 * Dollars are charged, đồng is quoted. Not the other way round.
 *
 * This used to be reversed, on the reasoning that a published price is a number
 * somebody chose rather than recorded money. Clerk Billing settles in **US
 * dollars only**, so it is recorded money: the card is debited in dollars and
 * the đồng figure is a conversion of that at the configured rate. The page
 * leads in đồng because that is the market it is read in, and names the dollar
 * amount beside it because that is the one that appears on a statement.
 *
 * The rate is the one configured for the whole product, so the two currencies
 * never disagree between this page and a dashboard.
 */
const RATE = configuredRateSync();

/*
 * shortcut: the three formatters below are pinned to `en-US`, so a ₫ figure
 * groups as ₫390,000 rather than ₫390.000 in Vietnamese. That is the currency
 * seam's business, not this page's — `src/lib/currency.ts` holds the one
 * deliberate rule about đồng grouping, and both should move together when the
 * number locale is addressed.
 */
const dong = (v: number) => `₫${v.toLocaleString('en-US')}`;

/** The figure Clerk charges, written as it appears on a card statement. */
const chargedUsd = (cents: number) =>
  (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' });

const dollars = (v: number) =>
  (v / RATE.vndPerUsd).toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  });

const show = (v: number, currency: Currency) =>
  currency === 'VND' ? dong(v) : dollars(v);

function CurrencyToggle({
  currency,
  onChange,
}: {
  currency: Currency;
  onChange: (c: Currency) => void;
}) {
  const t = useTranslations('pricing.rates');

  return (
    <div
      role="group"
      aria-label={t('currency')}
      className="inline-flex border border-gray-200 dark:border-gray-700"
    >
      {(['VND', 'USD'] as Currency[]).map((value, i) => {
        const on = currency === value;
        return (
          <button
            key={value}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(value)}
            className={`label-cap-sm h-8 px-3 transition-colors ${
              i === 1 ? 'border-l border-gray-200 dark:border-gray-700' : ''
            } ${
              on
                ? 'bg-brand-900 text-white dark:bg-brand-500'
                : 'bg-white text-gray-600 hover:bg-gray-100 dark:bg-transparent dark:text-gray-400 dark:hover:bg-white/8'
            }`}
          >
            {value === 'VND' ? '₫ VND' : '$ USD'}
          </button>
        );
      })}
    </div>
  );
}

function PeriodToggle({
  period,
  onChange,
}: {
  period: Period;
  onChange: (p: Period) => void;
}) {
  const t = useTranslations('pricing.rates');
  const options: Period[] = ['monthly', 'yearly'];

  return (
    <div
      role="group"
      aria-label={t('period')}
      className="inline-flex border border-gray-200 dark:border-gray-700"
    >
      {options.map((value, i) => {
        const on = period === value;
        return (
          <button
            key={value}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(value)}
            className={`label-cap-sm h-8 px-3 transition-colors ${
              i === 1 ? 'border-l border-gray-200 dark:border-gray-700' : ''
            } ${
              on
                ? 'bg-brand-900 text-white dark:bg-brand-500'
                : 'bg-white text-gray-600 hover:bg-gray-100 dark:bg-transparent dark:text-gray-400 dark:hover:bg-white/8'
            }`}
          >
            {t(value)}
          </button>
        );
      })}
    </div>
  );
}

function Amount({
  plan,
  period,
  currency,
  lead,
}: {
  plan: Plan;
  period: Period;
  currency: Currency;
  lead: boolean;
}) {
  const t = useTranslations('pricing.rates');
  const figure = lead ? 'text-white' : 'text-gray-900 dark:text-white';
  const unit = lead ? 'text-brand-100 dark:text-gray-400' : 'text-gray-600 dark:text-gray-400';

  if (plan.monthly === null) {
    return (
      <>
        <b
          aria-hidden="true"
          className={`block text-[44px] leading-none font-bold tracking-[-0.035em] ${
            lead ? 'text-brand-300' : 'text-gray-300 dark:text-gray-700'
          }`}
        >
          —
        </b>
        <span className={`label-cap-sm mt-3 block ${lead ? 'text-brand-100 dark:text-gray-400' : 'text-gray-600 dark:text-gray-400'}`}>
          {t('perEstimate')}
        </span>
      </>
    );
  }

  const amount = period === 'yearly' ? plan.yearly! : plan.monthly;

  return (
    <>
      <b
        className={`block text-[44px] leading-none font-bold tracking-[-0.035em] tabular sm:text-[54px] ${figure}`}
      >
        {show(amount, currency)}
      </b>
      <span className={`mt-3 block font-mono text-[11px] tabular ${unit}`}>
        {plan.monthly === 0
          ? t('noCharge')
          : period === 'yearly'
            ? t('perYearWithMonthly', {
                monthly: show(Math.round(plan.yearly! / 12), currency),
              })
            : t('perMonth')}
      </span>
      {/*
        The debited amount, named where the reader is looking at đồng. A quote
        of ₫390,000 that arrives on a statement as $15.16 is a surprise this
        sheet is built not to spring.
      */}
      {plan.monthly > 0 && currency === 'VND' && (
        <span className={`mt-1 block font-mono text-[11px] tabular ${unit}`}>
          {t('debited', {
            amount: chargedUsd(period === 'yearly' ? plan.annualUsdCents : plan.usdCents),
          })}
        </span>
      )}
    </>
  );
}

export default function PlanRates() {
  const t = useTranslations('pricing');
  const [period, setPeriod] = useState<Period>('monthly');
  const [currency, setCurrency] = useState<Currency>('VND');

  return (
    <>
      <div className="flex flex-col gap-8 px-4 py-7 sm:px-5 lg:flex-row lg:items-start lg:gap-12">
        <div className="lg:flex-1">
          <h1 className="max-w-[22ch] text-[34px] leading-[1.02] font-bold tracking-[-0.03em] text-gray-900 sm:text-[44px] dark:text-white">
            {t('rates.title')}
          </h1>
          <p className="mt-4 max-w-[52ch] text-[14px] leading-5 text-gray-600 dark:text-gray-400">
            {t('rates.body')}
          </p>
        </div>
        <div className="lg:shrink-0 lg:pt-1">
          <div className="flex flex-wrap gap-2">
            <PeriodToggle period={period} onChange={setPeriod} />
            <CurrencyToggle currency={currency} onChange={setCurrency} />
          </div>
          {/* Two whole sentences, not one assembled from halves: the second only
              applies to đồng, which is the converted reading. Dollars need none —
              that figure is what Clerk charges, not a conversion of anything. */}
          <p className="mt-3 max-w-[34ch] text-[12px] leading-[17px] text-gray-600 dark:text-gray-400">
            {t('rates.noteYearly')}
            {currency === 'VND' ? (
              <>
                {' '}
                {t('rates.noteConverted', {
                  rate: RATE.vndPerUsd.toLocaleString('en-US', { maximumFractionDigits: 0 }),
                  asOf: RATE.asOf ?? 'none',
                  placeholder: RATE.source === 'fallback' ? 'yes' : 'no',
                })}
              </>
            ) : null}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 border-t border-gray-200 lg:grid-cols-3 dark:border-gray-800">
        {PLANS.map((plan, i) => {
          const lead = plan.key === 'growth';
          return (
            <section
              key={plan.key}
              aria-label={t('rates.planLabel', { name: plan.name })}
              className={`flex flex-col border-gray-200 dark:border-gray-800 ${
                i < PLANS.length - 1 ? 'border-b lg:border-r lg:border-b-0' : ''
              } ${lead ? 'bg-brand-900 dark:bg-white/[0.10]' : ''}`}
            >
              <div className="flex flex-1 flex-col px-4 pt-6 pb-7 sm:px-5">
                <div className="flex items-baseline justify-between gap-3">
                  <h2
                    className={`text-[26px] leading-none font-bold tracking-[-0.02em] ${
                      lead ? 'text-white' : 'text-gray-900 dark:text-white'
                    }`}
                  >
                    {plan.name}
                  </h2>
                  {lead ? (
                    <span className="label-cap-sm text-brand-300 dark:text-gray-400">
                      {t('rates.defaultPlan')}
                    </span>
                  ) : null}
                </div>

                {/* A fixed slot so three different kinds of amount — a zero,
                    a figure, and an absence — start their next line together. */}
                <div className="mt-5 min-h-[84px]">
                  <Amount plan={plan} period={period} currency={currency} lead={lead} />
                </div>

                <p
                  className={`mt-5 max-w-[34ch] grow text-[14px] leading-5 ${
                    lead ? 'text-brand-100 dark:text-gray-400' : 'text-gray-600 dark:text-gray-400'
                  }`}
                >
                  {t(`plans.${plan.key}.who`)}
                </p>

                <Link
                  href={plan.href}
                  className={`mt-6 flex h-11 items-center justify-center rounded-sm px-5 text-[14px] font-semibold transition-colors ${
                    lead
                      ? 'bg-gray-50 text-brand-900 hover:bg-white'
                      : 'border border-gray-300 bg-white text-gray-800 hover:bg-gray-100 dark:border-gray-700 dark:bg-transparent dark:text-gray-100 dark:hover:bg-white/8'
                  }`}
                >
                  {t(`plans.${plan.key}.cta`)}
                </Link>
                <p
                  className={`mt-3 text-[12px] leading-[17px] ${
                    lead ? 'text-brand-200 dark:text-gray-400' : 'text-gray-600 dark:text-gray-400'
                  }`}
                >
                  {t(`plans.${plan.key}.aside`)}
                </p>
              </div>

              {/* The four bounds that govern the plan, read as a field strip. */}
              <dl
                className={`mt-auto border-t ${
                  lead ? 'border-white/15' : 'border-gray-200 dark:border-gray-800'
                }`}
              >
                {LIMIT_KEYS.map((limit, j) => (
                  <div
                    key={limit}
                    className={`flex items-baseline justify-between gap-4 px-4 py-2.5 sm:px-5 ${
                      j > 0
                        ? lead
                          ? 'border-t border-white/10'
                          : 'border-t border-gray-100 dark:border-gray-800'
                        : ''
                    }`}
                  >
                    <dt className={`label-cap ${lead ? '!text-brand-300 dark:!text-gray-400' : ''}`}>
                      {t(`limits.${limit}`)}
                    </dt>
                    <dd
                      className={`font-mono text-[13px] tabular ${
                        lead ? 'text-white' : 'text-gray-900 dark:text-gray-100'
                      }`}
                    >
                      {t(`plans.${plan.key}.limits.${limit}`)}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          );
        })}
      </div>
    </>
  );
}
