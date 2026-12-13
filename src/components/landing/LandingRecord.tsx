import Link from 'next/link';

import { PublicFooter, PublicHeader, type NavItem } from './PublicChrome';

/**
 * The public landing page.
 *
 * It used to be a printed record: numbered forms, a column rule between every
 * field, and the product's own vocabulary ("par", "in band", "Form RC-02") as
 * the page's furniture. That read as a document about a system rather than as
 * the system, which is the thing this rewrite is answering.
 *
 * Now it shows the console doing its job. Every figure on the page is the
 * shape of a real one — a plate, a fix with its age and source, a rental's
 * event chain — and the preview is labelled as sample throughout, because a
 * page that invents a customer is worse than a page with no numbers on it.
 */

const NAV: NavItem[] = [
  ['#track', 'Tracking'],
  ['#rent', 'Rentals'],
  ['#plan', 'Capacity'],
  ['/pricing', 'Pricing'],
];

/* ── drawn marks ──────────────────────────────────────────────────────────
   One stroke weight, one grid. An emoji is not an icon system.            */

function Icon({ d, className = '' }: { d: string; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`h-5 w-5 ${className}`}
      aria-hidden="true"
    >
      <path d={d} />
    </svg>
  );
}

const PIN = 'M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11Z M12 10.5v.01';
const CLOCK = 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z M12 7.5V12l3 1.8';
const CHART = 'M4 20V9 M10 20V4 M16 20v-7 M22 20H2';

/* ── the console preview ─────────────────────────────────────────────── */

type Machine = {
  plate: string;
  model: string;
  renter: string;
  state: 'overdue' | 'due' | 'out' | 'free';
  delta: string;
  fix: string;
  pct: number;
};

const MACHINES: Machine[] = [
  { plate: '59H2-337.90', model: 'Honda Vision 110', renter: 'ref X6QANT', state: 'overdue', delta: 'Overdue 1h 42m', fix: '4m ago · magnet tag', pct: 100 },
  { plate: '59P1-884.21', model: 'Yamaha Janus', renter: 'ref K2WPLD', state: 'overdue', delta: 'Overdue 18m', fix: '12m ago · magnet tag', pct: 100 },
  { plate: '59H1-204.77', model: 'Honda Vision 110', renter: 'ref M9TRZB', state: 'due', delta: 'Due in 18m', fix: '2m ago · magnet tag', pct: 94 },
  { plate: '59V3-119.08', model: 'Pega Aura e-bike', renter: 'ref P4LSVC', state: 'out', delta: '3h 05m left · 84%', fix: '1m ago · magnet tag', pct: 62 },
  { plate: '59K2-660.14', model: 'Honda Air Blade', renter: 'ref T8HQRM', state: 'out', delta: '6h 40m left', fix: '41m ago · station', pct: 38 },
];

const TONE: Record<Machine['state'], { bar: string; text: string; pin: string }> = {
  overdue: { bar: 'bg-error-500', text: 'text-error-600 dark:text-error-400', pin: '#dc2626' },
  due: { bar: 'bg-warning-500', text: 'text-warning-600 dark:text-warning-400', pin: '#d97706' },
  out: { bar: 'bg-brand-500', text: 'text-brand-600 dark:text-brand-400', pin: '#5a5fe0' },
  free: { bar: 'bg-success-500', text: 'text-success-600 dark:text-success-400', pin: '#16a34a' },
};

const PINS = [
  { x: 24, y: 30, s: 'overdue' as const },
  { x: 52, y: 46, s: 'overdue' as const },
  { x: 38, y: 64, s: 'due' as const },
  { x: 67, y: 33, s: 'out' as const },
  { x: 58, y: 72, s: 'out' as const },
  { x: 78, y: 55, s: 'out' as const },
  { x: 18, y: 52, s: 'free' as const },
  { x: 73, y: 76, s: 'free' as const },
];

function Stat({ n, label, tone }: { n: string; label: string; tone: string }) {
  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <span className={`h-9 w-1 shrink-0 rounded-full ${tone}`} />
      <span>
        <span className="block text-[21px] leading-none font-bold text-gray-900 tabular dark:text-gray-100">
          {n}
        </span>
        <span className="mt-1 block text-[12.5px] text-gray-500 dark:text-gray-400">
          {label}
        </span>
      </span>
    </div>
  );
}

function ConsolePreview() {
  return (
    <figure className="card-surface overflow-hidden">
      <div className="flex flex-wrap divide-x divide-gray-200 border-b border-gray-200 dark:divide-gray-800 dark:border-gray-800">
        <Stat n="12" label="Free to rent" tone="bg-success-500" />
        <Stat n="23" label="On the road" tone="bg-brand-500" />
        <Stat n="2" label="Overdue now" tone="bg-error-500" />
        <Stat n="3" label="In the shop" tone="bg-warning-500" />
      </div>

      <div className="grid lg:grid-cols-[minmax(0,1fr)_300px]">
        {/* The map area. A grid field rather than a tiled basemap: this is a
            preview on a marketing page, and a fake city is a lie. */}
        <div
          className="relative min-h-[232px] bg-gray-100 bg-[image:linear-gradient(rgba(0,0,0,.05)_1px,transparent_1px),linear-gradient(90deg,rgba(0,0,0,.05)_1px,transparent_1px)] bg-[length:44px_44px] dark:bg-gray-950/60 dark:bg-[image:linear-gradient(rgba(255,255,255,.055)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,.055)_1px,transparent_1px)]"
        >
          <svg
            className="absolute inset-0 h-full w-full"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <polyline
              points="24,30 33,37 44,41 52,46"
              fill="none"
              stroke="#5a5fe0"
              strokeOpacity=".45"
              strokeWidth=".7"
              vectorEffect="non-scaling-stroke"
            />
            <polyline
              points="67,33 71,43 76,49 78,55"
              fill="none"
              stroke="#5a5fe0"
              strokeOpacity=".45"
              strokeWidth=".7"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          {PINS.map((p, i) => (
            <span
              key={i}
              className="absolute block h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-white dark:ring-gray-dark"
              style={{ left: `${p.x}%`, top: `${p.y}%`, background: TONE[p.s].pin }}
            />
          ))}
          <figcaption className="absolute bottom-3 left-3 rounded-md bg-white/95 px-2.5 py-1.5 text-[12px] text-gray-600 shadow-theme-sm dark:bg-gray-dark/95 dark:text-gray-400">
            Sample fleet · every pin carries its own last fix
          </figcaption>
        </div>

        <ul className="divide-y divide-gray-200 border-t border-gray-200 lg:border-t-0 lg:border-l dark:divide-gray-800 dark:border-gray-800">
          {MACHINES.map((m) => (
            <li key={m.plate} className="px-4 py-3">
              <div className="flex items-baseline justify-between gap-3">
                <span className="truncate text-[13.5px] font-semibold text-gray-900 tabular dark:text-gray-100">
                  {m.plate}
                </span>
                <span className={`shrink-0 text-[12px] font-semibold ${TONE[m.state].text}`}>
                  {m.delta}
                </span>
              </div>
              <div className="mt-0.5 truncate text-[12.5px] text-gray-500 dark:text-gray-400">
                {m.model} · {m.renter}
              </div>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-gray-200 dark:bg-white/10">
                <span
                  className={`block h-full rounded-full ${TONE[m.state].bar}`}
                  style={{ width: `${m.pct}%` }}
                />
              </div>
              <div className="mt-1.5 text-[12px] text-gray-500 dark:text-gray-400">
                Last fix {m.fix}
              </div>
            </li>
          ))}
        </ul>
      </div>
    </figure>
  );
}

/* ── sections ────────────────────────────────────────────────────────── */

function Feature({
  id,
  icon,
  title,
  body,
  children,
}: {
  id: string;
  icon: string;
  title: string;
  body: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-20 py-14">
      <div className="grid gap-8 lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)] lg:gap-14">
        <div>
          <span className="inline-flex h-10 w-10 items-center justify-center rounded-md bg-brand-50 text-brand-600 dark:bg-brand-500/15 dark:text-brand-400">
            <Icon d={icon} />
          </span>
          <h2 className="mt-4 text-title-md font-semibold tracking-tight text-gray-900 dark:text-gray-100">
            {title}
          </h2>
          <p className="mt-3 max-w-[48ch] text-theme-sm leading-6 text-gray-600 dark:text-gray-400">
            {body}
          </p>
        </div>
        <div className="min-w-0">{children}</div>
      </div>
    </section>
  );
}

const EVENTS = [
  { word: 'Handed out', when: 'Bến Thành · 14 Dec, 09:12', note: '4.1 L fuel · licence A1 checked', tone: 'bg-success-500' },
  { word: 'Position recorded', when: 'Magnet tag · 11:38', note: 'accuracy ±11 m', tone: 'bg-success-500' },
  { word: 'Due back', when: '10:00 · missed', note: 'late fee accruing at $0.75/h', tone: 'bg-error-500' },
];

export default function LandingRecord() {
  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-950">
      <PublicHeader nav={NAV} navLabel="Sections of this page" />

      <main>
        <section className="mx-auto max-w-[1536px] px-4 pt-12 pb-10 sm:px-6">
          <div className="grid gap-10 lg:grid-cols-[minmax(0,460px)_minmax(0,1fr)] lg:items-center lg:gap-14">
            <div>
              <h1 className="max-w-[17ch] text-title-xl leading-[1.08] font-bold tracking-tight text-gray-900 sm:text-title-2xl dark:text-gray-100">
                Hand out a scooter. Your availability follows by itself.
              </h1>
              <p className="mt-5 max-w-[50ch] text-theme-xl leading-7 text-gray-600 dark:text-gray-400">
                Ascendry keeps a rental fleet and the money it makes in
                agreement. Every machine has a recorded position, every rental
                is a chain of recorded events, and nobody types a count.
              </p>
              <div className="mt-7 flex flex-wrap items-center gap-3">
                <Link
                  href="/sign-up"
                  className="btn-label flex h-11 items-center justify-center bg-brand-500 px-6 text-white shadow-theme-sm transition-colors hover:bg-brand-600"
                >
                  Create account
                </Link>
                <Link
                  href="/pricing"
                  className="btn-label flex h-11 items-center justify-center border border-gray-300 bg-white px-6 text-gray-700 transition-colors hover:bg-gray-100 dark:border-gray-700 dark:bg-transparent dark:text-gray-300 dark:hover:bg-white/5"
                >
                  See pricing
                </Link>
              </div>
              <p className="mt-4 text-theme-sm text-gray-500 dark:text-gray-400">
                Already have an account?{' '}
                <Link
                  href="/sign-in"
                  className="font-semibold text-brand-600 underline dark:text-brand-400"
                >
                  Sign in
                </Link>
              </p>
            </div>
            <div className="min-w-0">
              <ConsolePreview />
            </div>
          </div>
        </section>

        <div className="mx-auto max-w-[1536px] divide-y divide-gray-200 px-4 sm:px-6 dark:divide-gray-800">
          <Feature
            id="track"
            icon={PIN}
            title="A position is a reading, not a guess."
            body="A machine's location is the latest row of an append-only ledger, so every pin leads back to the reading that put it there — and says which source reported it and how long ago. A fix that has gone stale says so rather than quietly standing in for the truth."
          >
            <div className="card-surface overflow-hidden">
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b border-gray-200 dark:border-gray-800">
                    {['Plate', 'Source', 'Accuracy', 'Age'].map((h, i) => (
                      <th
                        key={h}
                        className={`px-4 py-2.5 text-[12.5px] font-medium text-gray-500 dark:text-gray-400 ${i > 1 ? 'text-right' : ''}`}
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200 dark:divide-gray-800">
                  {[
                    ['59V3-119.08', 'Magnet tag', '6 m', '1m'],
                    ['59K2-660.14', 'Magnet tag', '8 m', '2m'],
                    ['59H2-337.90', 'Magnet tag', '11 m', '4m'],
                    ['59P1-884.21', 'Station', '340 m', '41m'],
                  ].map((r, i) => (
                    <tr key={r[0]} className={i === 3 ? 'opacity-55' : ''}>
                      <td className="px-4 py-3 text-theme-sm font-semibold text-gray-900 tabular dark:text-gray-100">
                        {r[0]}
                      </td>
                      <td className="px-4 py-3 text-theme-sm text-gray-600 dark:text-gray-400">
                        {r[1]}
                      </td>
                      <td className="px-4 py-3 text-right text-theme-sm text-gray-600 tabular dark:text-gray-400">
                        {r[2]}
                      </td>
                      <td className="px-4 py-3 text-right text-theme-sm text-gray-600 tabular dark:text-gray-400">
                        {r[3]}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="border-t border-gray-200 px-4 py-3 text-[12.5px] text-gray-500 dark:border-gray-800 dark:text-gray-400">
                The last row is dimmed because its fix is 41 minutes old and came
                from the station, not the machine. Sample data.
              </p>
            </div>
          </Feature>

          <Feature
            id="rent"
            icon={CLOCK}
            title="A rental is the chain of what happened to it."
            body="Status is not a field somebody edits — it is the fold of an event ledger. Handed out, extended, returned late: each one is a row, with who did it, when, and the fuel or charge at the time. The counter writes history; the screens read it."
          >
            <div className="card-surface p-5">
              <div className="flex flex-wrap items-baseline justify-between gap-3 pb-4">
                <span className="text-theme-xl font-semibold text-gray-900 tabular dark:text-gray-100">
                  59H2-337.90
                </span>
                <span className="rounded-full bg-error-50 px-2.5 py-1 text-[12.5px] font-medium text-error-700 dark:bg-error-500/15 dark:text-error-400">
                  Overdue 1h 42m
                </span>
              </div>
              <ol className="relative">
                {EVENTS.map((e, i) => (
                  <li key={e.word} className="relative flex gap-3.5 pb-5 last:pb-0">
                    {i < EVENTS.length - 1 && (
                      <span className="absolute top-4 bottom-0 left-[5px] w-px border-l border-dashed border-gray-300 dark:border-gray-700" />
                    )}
                    <span
                      className={`relative mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${e.tone}`}
                    />
                    <span className="min-w-0">
                      <span className="block text-theme-sm font-semibold text-gray-900 dark:text-gray-100">
                        {e.word}
                      </span>
                      <span className="mt-0.5 block text-[12.5px] text-gray-500 dark:text-gray-400">
                        {e.when} · {e.note}
                      </span>
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          </Feature>

          <Feature
            id="plan"
            icon={CHART}
            title="What is free tomorrow is a query, not a hunch."
            body="A machine is available for a window when nothing overlaps it, no maintenance job is open on it, and an electric one has the charge to go. One rule, in one place, answering the counter, the storefront and the forecast with the same number."
          >
            <div className="card-surface p-5">
              <div className="flex items-baseline justify-between">
                <span className="text-theme-sm text-gray-500 dark:text-gray-400">
                  Free to rent, next seven days
                </span>
                <span className="text-theme-sm text-gray-500 dark:text-gray-400">
                  of 40 machines
                </span>
              </div>
              <div className="mt-5 flex items-end gap-2.5" aria-hidden="true">
                {[12, 9, 14, 7, 5, 11, 16].map((v, i) => (
                  <span key={i} className="flex min-w-0 flex-1 flex-col items-center gap-2">
                    <span
                      className={`w-full rounded-t-[3px] ${v <= 7 ? 'bg-warning-400' : 'bg-brand-400'}`}
                      style={{ height: `${v * 7}px` }}
                    />
                    <span className="text-[12px] text-gray-500 tabular dark:text-gray-400">
                      {v}
                    </span>
                  </span>
                ))}
              </div>
              <div className="mt-3 flex justify-between text-[12px] text-gray-500 dark:text-gray-400">
                <span>Mon</span>
                <span>Sun</span>
              </div>
              <p className="mt-4 border-t border-gray-200 pt-3 text-[12.5px] text-gray-500 dark:border-gray-800 dark:text-gray-400">
                Thursday and Friday fall under the ten you need for a normal
                weekend. Sample data.
              </p>
            </div>
          </Feature>
        </div>

        <section className="mx-auto max-w-[1536px] px-4 pb-16 sm:px-6">
          <div className="flex flex-col gap-6 rounded-md bg-brand-600 px-6 py-10 sm:px-10 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h2 className="max-w-[20ch] text-title-md font-semibold tracking-tight text-white">
                Start your own record.
              </h2>
              <p className="mt-2.5 max-w-[48ch] text-theme-sm leading-6 text-brand-100">
                Add your stations and your machines. Stop counting keys in a
                drawer.
              </p>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row lg:shrink-0">
              <Link
                href="/sign-up"
                className="btn-label flex h-11 items-center justify-center bg-white px-7 text-brand-700 transition-colors hover:bg-gray-100"
              >
                Create account
              </Link>
              <Link
                href="/pricing"
                className="btn-label flex h-11 items-center justify-center border border-white/35 px-7 text-white transition-colors hover:bg-white/10"
              >
                See pricing
              </Link>
            </div>
          </div>
        </section>
      </main>

      <PublicFooter
        formIndex="Fleet tracking · rentals · capacity planning"
        note="Every figure on this page is sample data, not a customer record"
      />
    </div>
  );
}
