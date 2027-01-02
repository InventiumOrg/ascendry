'use client';

/**
 * Sends the booking page to the printer.
 *
 * A confirmed booking is checked by hand at the counter, so the renter needs
 * something to hand over. Everything the shop asks for is already on the page —
 * the reference, the machine and its plate, the dates, the station, what is
 * owed and what the deposit is — and printing it is the whole feature.
 *
 * `window.print()` and not a generated PDF: a PDF route would have to re-read
 * the rental, re-apply the rate and re-translate every sentence, so the paper
 * and the screen would drift apart the first time either changed. The print
 * stylesheet in `globals.css` is the only place the two differ.
 *
 * It carries `print-hide` so the button is not itself on the paper. A client
 * component because `window` exists nowhere else; the page around it stays a
 * server component.
 *
 * The label arrives as a prop rather than from `useTranslations`. `/r/<ref>`
 * sits outside `(admin)/layout.tsx` and does not mount `LocaleBoundary`, so
 * there is no `NextIntlClientProvider` on this route — a hook here throws at
 * render. Mounting the provider to translate one word would also ship the whole
 * catalogue to a browser that needs six characters of it.
 */
export default function PrintButton({ label }: { label: string }) {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="print-hide label-cap-sm bg-brand-900 px-4 py-2.5 font-medium text-white transition-colors hover:bg-brand-800 dark:bg-brand-500 dark:hover:bg-brand-600"
    >
      {label}
    </button>
  );
}
