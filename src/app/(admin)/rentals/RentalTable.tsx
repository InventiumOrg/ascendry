import Link from 'next/link';
import { useTranslations } from 'next-intl';

import { Money } from '@/components/common/Money';
import { Empty } from '@/components/common/Panel';
import { FlowChip, RentalStatusChip } from '@/components/common/StatusChip';
import { When, describeGap } from '@/components/common/When';
import type { Rental } from '@/server/rentals';

/**
 * The rentals table, used by every queue.
 *
 * One table rather than four, because the queues differ in which rows they
 * fetch, not in what a row means. The clock column is the exception worth
 * noting: it reads forward for something not yet out and backward for something
 * overdue, so the same column answers "when" and "how late" without the reader
 * doing arithmetic at a counter.
 */
export function RentalTable({
  rentals,
  now = new Date(),
  empty,
  /** Hide the column that is constant in this queue. */
  hide = [],
}: {
  rentals: Rental[];
  now?: Date;
  empty: { what: string; how: string };
  hide?: ('status' | 'clock')[];
}) {
  const t = useTranslations('admin.rentals.table');

  if (rentals.length === 0) return <Empty what={empty.what} how={empty.how} />;

  return (
    <div className="overflow-x-auto">
      <table className="min-w-full tabular">
        <thead className="border-b border-gray-200 dark:border-gray-800">
          <tr className="text-left text-theme-xs font-medium text-gray-500 dark:text-gray-400">
            <th className="px-5 py-2.5 font-normal">{t('colReference')}</th>
            <th className="px-5 py-2.5 font-normal">{t('colCustomer')}</th>
            <th className="px-5 py-2.5 font-normal">{t('colMachine')}</th>
            <th className="px-5 py-2.5 font-normal">{t('colStation')}</th>
            <th className="px-5 py-2.5 font-normal">{t('colFrom')}</th>
            <th className="px-5 py-2.5 font-normal">{t('colDue')}</th>
            {!hide.includes('clock') && <th className="px-5 py-2.5 font-normal">{t('colClock')}</th>}
            {!hide.includes('status') && <th className="px-5 py-2.5 font-normal">{t('colState')}</th>}
            <th className="px-5 py-2.5 text-right font-normal">{t('colPriced')}</th>
            <th className="px-5 py-2.5 text-right font-normal">{t('colOwing')}</th>
          </tr>
        </thead>
        <tbody>
          {rentals.map((rental) => {
            const owing =
              rental.priceCents +
              rental.deliveryFeeCents +
              rental.lateFeeCents -
              rental.takenCents;
            const reference = rental.returnedAt ?? rental.dueAt;
            const gap = describeGap(now, reference);
            const settled = rental.returnedAt !== null;

            return (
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
                  <div className="mt-1 flex items-center gap-1.5">
                    <FlowChip flow={rental.flow} />
                    {rental.pickup === 'delivery' && (
                      <span className="label-cap !text-orange-600 dark:!text-orange-300">
                        {t('delivery')}
                      </span>
                    )}
                    {rental.heldDocuments > 0 && (
                      <span
                        className="label-cap !text-orange-600 dark:!text-orange-300"
                        title={t('heldTitle')}
                      >
                        {t('held', { count: rental.heldDocuments })}
                      </span>
                    )}
                  </div>
                </td>
                <td className="px-5 py-2.5 text-theme-sm">
                  <span className="text-gray-900 dark:text-white">{rental.customerName}</span>
                  <div className="font-mono text-[11px] text-gray-500 dark:text-gray-400">
                    {rental.customerPhone}
                  </div>
                  {rental.partnerName && (
                    <div className="text-[11px] text-gray-500 dark:text-gray-400">
                      {t('viaPartner', { name: rental.partnerName })}
                    </div>
                  )}
                </td>
                <td className="px-5 py-2.5 text-theme-sm">
                  {rental.plate ? (
                    <Link
                      href={`/fleet/${rental.vehicleId}`}
                      className="hover:underline"
                    >
                      {rental.plate}
                    </Link>
                  ) : rental.vehicleId ? (
                    <Link href={`/fleet/${rental.vehicleId}`} className="hover:underline">
                      #{rental.vehicleId}
                    </Link>
                  ) : (
                    <span className="text-gray-400 italic">{t('notAssigned')}</span>
                  )}
                  <div className="text-[11px] text-gray-500 dark:text-gray-400">
                    {rental.vehicleTypeName}
                  </div>
                </td>
                <td className="px-5 py-2.5 text-theme-xs text-gray-600 dark:text-gray-400">
                  {rental.stationName}
                </td>
                <td className="px-5 py-2.5 text-theme-xs">
                  <When at={rental.startAt} />
                </td>
                <td className="px-5 py-2.5 text-theme-xs">
                  <When at={rental.dueAt} />
                </td>
                {!hide.includes('clock') && (
                  <td className="px-5 py-2.5">
                    {settled ? (
                      <span className="font-mono text-[11px] text-gray-500 dark:text-gray-400">
                        {t.rich('backOn', { when: () => <When at={rental.returnedAt!} mode="date" /> })}
                      </span>
                    ) : (
                      <span
                        className={`font-mono text-[11px] tabular ${
                          gap.late
                            ? 'font-semibold text-error-600 dark:text-error-300'
                            : 'text-gray-600 dark:text-gray-400'
                        }`}
                      >
                        {gap.late ? t('lateSuffix', { text: gap.text }) : t('toGoSuffix', { text: gap.text })}
                      </span>
                    )}
                  </td>
                )}
                {!hide.includes('status') && (
                  <td className="px-5 py-2.5">
                    <RentalStatusChip status={rental.status} />
                  </td>
                )}
                <td className="px-5 py-2.5 text-right font-mono text-theme-xs">
                  <Money cents={rental.priceCents + rental.deliveryFeeCents} />
                  {rental.lateFeeCents > 0 && (
                    <div className="text-[11px] text-error-600 dark:text-error-300">
                      + <Money cents={rental.lateFeeCents} /> late
                    </div>
                  )}
                </td>
                <td className="px-5 py-2.5 text-right font-mono text-theme-xs">
                  {owing > 0 ? (
                    <span className="font-semibold text-gray-900 dark:text-white">
                      <Money cents={owing} />
                    </span>
                  ) : (
                    <span className="text-success-600 dark:text-success-300">{t('settled')}</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default RentalTable;
