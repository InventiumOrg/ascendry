'use client';

import { useActionState, type ReactNode } from 'react';
import { useFormStatus } from 'react-dom';

export type ActionResult = { ok: boolean; message: string };

/**
 * What any action this form can post to must return.
 *
 * `message` is optional so a success that carries structured data — a booking
 * reference, a quoted price — does not have to invent a sentence just to be
 * accepted here. `onDone` receives the result at its own type, so a caller
 * reads `result.reference` rather than parsing it back out of prose.
 */
export type FormResult = { ok: boolean; message?: string };

/**
 * A form that shows what happened.
 *
 * Every counter action can fail for a reason the person needs to read — the
 * machine was promised to somebody else, the rate card has no price for a
 * rental that long — so the result is rendered in the form rather than thrown.
 * Silence after a submit is the one outcome this makes impossible.
 *
 * The action is adapted to `useActionState`'s shape here instead of in every
 * action, so the server modules keep the signature the API routes also call.
 */
export function ActionForm<R extends FormResult>({
  action,
  children,
  className = '',
  onDone,
}: {
  action: (form: FormData) => Promise<R>;
  children: ReactNode;
  className?: string;
  /** Rendered under the form once there is a result, e.g. a link onward. */
  onDone?: (result: R) => ReactNode;
}) {
  const [result, submit] = useActionState(
    async (_previous: R | null, form: FormData) => action(form),
    null,
  );

  return (
    <form action={submit} className={className}>
      {children}
      {result?.message && (
        <p
          role="status"
          className={`mt-3 text-theme-sm ${
            result.ok
              ? 'text-success-700 dark:text-success-300'
              : 'text-error-600 dark:text-error-300'
          }`}
        >
          {result.message}
        </p>
      )}
      {result && onDone?.(result)}
    </form>
  );
}

/**
 * A submit button that says what it is doing while it does it.
 *
 * `useFormStatus` has to be read by a child of the form, which is the only
 * reason this is its own component.
 */
export function Submit({
  children,
  busy,
  tone = 'primary',
  className = '',
  confirm,
}: {
  children: ReactNode;
  /** The word shown while in flight. Defaults to the label plus an ellipsis. */
  busy?: string;
  tone?: 'primary' | 'quiet' | 'danger';
  className?: string;
  /** Asked before submitting. For anything that cannot be undone. */
  confirm?: string;
}) {
  const { pending } = useFormStatus();

  const tones = {
    primary:
      'bg-brand-500 text-white hover:bg-brand-600 disabled:bg-brand-300 dark:disabled:bg-brand-800',
    quiet:
      'border border-gray-300 text-gray-800 hover:bg-gray-50 disabled:text-gray-400 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-white/5',
    danger:
      'border border-error-300 text-error-700 hover:bg-error-50 disabled:text-error-300 dark:border-error-800 dark:text-error-300 dark:hover:bg-error-500/10',
  };

  return (
    <button
      type="submit"
      disabled={pending}
      onClick={
        confirm
          ? (event) => {
              if (!window.confirm(confirm)) event.preventDefault();
            }
          : undefined
      }
      className={`btn-label inline-flex items-center justify-center px-4 py-2.5 transition-colors disabled:cursor-not-allowed ${tones[tone]} ${className}`}
    >
      {pending ? (busy ?? `${String(children)}…`) : children}
    </button>
  );
}

/** A labelled field. The label is always present, never a placeholder. */
export function Field({
  label,
  hint,
  children,
  className = '',
}: {
  label: string;
  hint?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={`block ${className}`}>
      <span className="label-cap">{label}</span>
      <div className="mt-1.5">{children}</div>
      {hint && (
        <span className="mt-1 block text-theme-xs text-gray-500 dark:text-gray-400">
          {hint}
        </span>
      )}
    </label>
  );
}

/** The one input style, so a form is not assembled from six of them. */
export const inputClass =
  'w-full border border-gray-300 bg-white px-3 py-2 text-theme-sm text-gray-900 tabular placeholder:text-gray-400 focus:border-brand-400 focus:ring-2 focus:ring-brand-500/15 focus:outline-none dark:border-gray-700 dark:bg-gray-900 dark:text-white';

export default ActionForm;
