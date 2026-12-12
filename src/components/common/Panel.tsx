import type { ReactNode } from 'react';

/**
 * A titled field of content, with room for a figure or a control in its header.
 *
 * The one container this interface uses. `ComponentCard` came from the template
 * and takes only a title and a description; nearly every panel here needs
 * something on the right of its header — a window picker, a count, a link — and
 * a second container with an `aside` slot beats threading children through the
 * first one's description.
 */
export function Panel({
  title,
  note,
  aside,
  children,
  flush = false,
  className = '',
}: {
  title?: string;
  note?: string;
  /** Right of the header: a control, a total, a link. */
  aside?: ReactNode;
  children: ReactNode;
  /** No padding, for a table or a map that should meet the border. */
  flush?: boolean;
  className?: string;
}) {
  return (
    <section
      className={`border border-gray-200 bg-white dark:border-gray-800 dark:bg-white/[0.03] ${className}`}
    >
      {(title || aside || note) && (
        <header className="flex flex-wrap items-start justify-between gap-x-5 gap-y-2 border-b border-gray-200 px-5 py-3.5 dark:border-gray-800">
          <div className="min-w-0">
            {title && (
              <h2 className="label-cap-sm font-medium text-gray-900 dark:text-white">
                {title}
              </h2>
            )}
            {note && (
              <p className="mt-1 max-w-prose text-theme-xs text-gray-600 dark:text-gray-400">
                {note}
              </p>
            )}
          </div>
          {aside && <div className="shrink-0">{aside}</div>}
        </header>
      )}
      <div className={flush ? '' : 'p-4 sm:p-5'}>{children}</div>
    </section>
  );
}

/**
 * What a surface says when it has nothing to show.
 *
 * Always two sentences: what is absent, and what would put something here. An
 * empty panel that only says "No results" leaves the reader unable to tell a
 * quiet morning from a broken query.
 */
export function Empty({ what, how }: { what: string; how: string }) {
  return (
    <div className="px-5 py-10 text-center">
      <p className="text-theme-sm font-semibold text-gray-900 dark:text-white">{what}</p>
      <p className="mx-auto mt-1.5 max-w-sm text-sm text-gray-600 dark:text-gray-400">
        {how}
      </p>
    </div>
  );
}

/**
 * A figure and what it is measured against, side by side.
 *
 * The house rule, in its smallest form: a number alone is a number, and the
 * thing it should be compared with belongs in the same mark. `against` is not
 * optional prose — it is the denominator.
 */
export function Readout({
  label,
  value,
  against,
  state = 'neutral',
}: {
  label: string;
  value: ReactNode;
  /** The comparison that makes the figure mean something. */
  against?: ReactNode;
  state?: 'neutral' | 'good' | 'warn' | 'breach';
}) {
  const tone =
    state === 'good'
      ? 'text-success-600 dark:text-success-300'
      : state === 'warn'
        ? 'text-orange-600 dark:text-orange-300'
        : state === 'breach'
          ? 'text-error-600 dark:text-error-300'
          : 'text-gray-900 dark:text-white';

  return (
    <div className="min-w-0">
      <div className="label-cap">{label}</div>
      <div className={`mt-1.5 text-title-sm font-bold tabular ${tone}`}>{value}</div>
      {against && (
        <div className="mt-0.5 font-mono text-[11px] text-gray-600 tabular dark:text-gray-400">
          {against}
        </div>
      )}
    </div>
  );
}

export default Panel;
