'use client';

import { useCurrency } from '@/context/CurrencyContext';

/**
 * An amount held in US cents, shown in whichever currency the reader chose.
 *
 * A Client Component on purpose, even though most callers are Server
 * Components. Rendering one inside a server page is ordinary, and it means the
 * choice does not have to be threaded as a prop through every page, board and
 * table that happens to show money — a thread that would be forgotten exactly
 * once and leave one figure in the wrong currency.
 *
 * `title` still carries the conversion note when viewing đồng, as a
 * convenience for a mouse. It is not how the rule is satisfied: a title
 * attribute is invisible to a reader and unreachable on a touch screen, so
 * every surface that shows đồng also renders a visible `<RateNote />`.
 */
export function Money({
  cents,
  short = false,
  className,
}: {
  cents: number;
  /** Shorten for an axis or a narrow cell. Never where the exact figure matters. */
  short?: boolean;
  className?: string;
}) {
  const { money, moneyShort, note } = useCurrency();
  return (
    <span className={className} title={note ?? undefined}>
      {short ? moneyShort(cents) : money(cents)}
    </span>
  );
}

export default Money;
