'use client';

import { useCurrency } from '@/context/CurrencyContext';

/**
 * The rate a đồng figure was converted at, and the date that rate was true.
 *
 * Visible text, deliberately. This used to ride along as a `title` attribute on
 * every `<Money>`, which is invisible to anyone reading rather than hovering,
 * and unreachable entirely on a touch screen — where most renters are. A
 * product rule that says "every đồng figure prints its rate" is not satisfied
 * by a tooltip.
 *
 * Renders nothing in USD, because a dollar figure is the stored record rather
 * than a conversion of one, and nothing qualifies it.
 *
 * Place it once per surface, near the money rather than in a page footer: one
 * note covering a group of figures is enough, but it has to be somewhere the
 * eye that read the figure will also land.
 */
export function RateNote({ className = '' }: { className?: string }) {
  const { note } = useCurrency();
  if (!note) return null;

  return (
    <p className={`text-theme-xs text-gray-500 dark:text-gray-400 ${className}`}>
      {note}
    </p>
  );
}

export default RateNote;
