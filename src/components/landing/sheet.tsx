/**
 * The parts the public pages are built from.
 *
 * These were sheets of stationery: a hairline rectangle with a form
 * designation — "Form RS-01 · what it costs" — printed on its own top strip.
 * That furniture is what made the product read as a printed record rather
 * than a platform, so the designation is gone and the descriptive half of it
 * now serves as the section's own quiet caption. `form` keeps its name so the
 * call sites did not all have to change; it carries a sentence, not a number.
 */

/** The four signals, as the state word uses them. */
export type Tone = 'in-band' | 'at-bound' | 'breach' | 'none' | 'off';

const FILL: Record<Exclude<Tone, 'off'>, string> = {
  'in-band': 'bg-success-50 text-success-700 dark:bg-success-500/15 dark:text-success-300',
  'at-bound': 'bg-warning-50 text-warning-700 dark:bg-warning-500/15 dark:text-warning-300',
  breach: 'bg-error-50 text-error-700 dark:bg-error-500/15 dark:text-error-300',
  none: 'bg-gray-100 text-gray-600 dark:bg-white/6 dark:text-gray-400',
};

/** A pill carrying a tinted wash of its own colour. */
export function StateMark({ label, tone }: { label: string; tone: Tone }) {
  if (tone === 'off') {
    // Out of play desaturates on a transparent field; it never takes a fill.
    return (
      <span className="inline-block px-2.5 py-1 text-[12.5px] font-medium whitespace-nowrap text-gray-400">
        {label}
      </span>
    );
  }
  return (
    <span
      className={`inline-block rounded-full px-2.5 py-1 text-[12.5px] font-medium whitespace-nowrap ${FILL[tone]}`}
    >
      {label}
    </span>
  );
}

export function Sheet({
  id,
  form,
  note,
  children,
}: {
  id?: string;
  form: string;
  note: string;
  children: React.ReactNode;
}) {
  return (
    <section
      id={id}
      className="card-surface scroll-mt-16"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 px-4 pt-4 sm:px-5">
        <span className="text-theme-sm text-gray-500 dark:text-gray-400">
          {form.includes('·') ? form.split('·').slice(1).join('·').trim() : form}
        </span>
        <span className="text-theme-sm text-gray-500 dark:text-gray-400">{note}</span>
      </div>
      {children}
    </section>
  );
}

export function Th({
  children,
  className = '',
  scope = 'col',
}: {
  children: React.ReactNode;
  className?: string;
  scope?: 'col' | 'row';
}) {
  return (
    <th
      scope={scope}
      className={`label-cap border-b border-gray-900 px-3 py-2.5 text-left font-normal whitespace-nowrap dark:border-gray-100 ${className}`}
    >
      {children}
    </th>
  );
}

export const CELL = 'border-b border-gray-100 px-3 py-3.5 align-middle dark:border-gray-800';
export const FIG = 'text-right font-mono text-[13px] tabular whitespace-nowrap';
export const SUB =
  'mt-0.5 block font-mono text-[12px] leading-[17px] text-gray-600 lg:text-[11px] dark:text-gray-400';
