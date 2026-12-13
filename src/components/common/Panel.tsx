import type { ReactNode } from 'react';

/**
 * The one container this product uses: white paper, 6px, one soft shadow.
 *
 * No border. A card that is both outlined and shadowed reads as two boxes
 * stacked, and the header rule that used to divide this one made every panel
 * look like a form on a printed sheet. The title is a heading now rather than
 * a tracked mono eyebrow, which is the single change that stops a dense screen
 * reading as a document.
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
    <section className={`card-surface ${className}`}>
      {(title || aside || note) && (
        <header className="flex flex-wrap items-start justify-between gap-x-5 gap-y-2 px-5 pt-5 pb-4">
          <div className="min-w-0">
            {title && (
              <h2 className="text-theme-xl font-semibold text-gray-900 dark:text-gray-100">
                {title}
              </h2>
            )}
            {note && (
              <p className="mt-1 max-w-prose text-theme-sm text-gray-500 dark:text-gray-400">
                {note}
              </p>
            )}
          </div>
          {aside && <div className="shrink-0">{aside}</div>}
        </header>
      )}
      <div className={flush ? '' : 'px-5 pb-5'}>{children}</div>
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
      <p className="text-theme-sm font-semibold text-gray-900 dark:text-gray-100">{what}</p>
      <p className="mx-auto mt-1.5 max-w-sm text-theme-sm text-gray-500 dark:text-gray-400">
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
      ? 'text-success-600 dark:text-success-400'
      : state === 'warn'
        ? 'text-warning-600 dark:text-warning-400'
        : state === 'breach'
          ? 'text-error-600 dark:text-error-400'
          : 'text-gray-900 dark:text-gray-100';

  return (
    <div className="min-w-0">
      <div className="text-theme-sm text-gray-500 dark:text-gray-400">{label}</div>
      <div className={`mt-1 text-title-sm font-bold tabular ${tone}`} data-figure>
        {value}
      </div>
      {against && (
        <div className="mt-0.5 text-theme-xs text-gray-500 tabular dark:text-gray-400">
          {against}
        </div>
      )}
    </div>
  );
}

export default Panel;
