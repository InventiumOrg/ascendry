/**
 * The product mark: a wheel with a tracked position on its rim.
 *
 * Drawn rather than set, because a letterform in a box is a placeholder and an
 * emoji is not an icon system. One stroke weight, matching the nav icons.
 *
 * This file is the only place the geometry is written down. The console rail
 * and the public header both render it, and `src/app/icon.svg` and
 * `src/app/favicon.ico` are renders of the same circles and ticks at icon
 * sizes — so the browser tab and the screen behind it cannot drift apart.
 * Changing the shape means changing it here and re-running
 * `npm run build:favicon`.
 */
export default function AscendryMark({
  /** The tile around the glyph. Size and shadow only — colour is fixed. */
  tileClassName = 'h-8 w-8 shadow-[0_2px_6px_0_rgba(90,95,224,0.35)]',
  /** Glyph size in px. The viewBox is 24, so 19 fills an 8-unit tile. */
  glyphSize = 19,
}: {
  tileClassName?: string;
  glyphSize?: number;
}) {
  return (
    <span
      className={`flex shrink-0 items-center justify-center rounded-md bg-brand-500 text-white ${tileClassName}`}
    >
      <svg
        width={glyphSize}
        height={glyphSize}
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="7.5" stroke="currentColor" strokeWidth="1.8" />
        <circle cx="12" cy="12" r="1.9" fill="currentColor" />
        <path d="M12 4.5V7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        <path d="M18.5 15.5 16.2 14.2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        <path d="M5.5 15.5 7.8 14.2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    </span>
  );
}
