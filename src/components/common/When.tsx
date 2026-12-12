/**
 * A moment, written the same way everywhere.
 *
 * Server-rendered deliberately, with a fixed locale and the business's own time
 * zone, so the string in the HTML is the string the reader sees. Formatting a
 * date in the browser instead would hydrate to a different answer for a reader
 * in another zone — and two staff comparing screens over a counter would see
 * two different hand-out times for one rental.
 */

const ZONE = process.env.NEXT_PUBLIC_TIME_ZONE || 'Asia/Ho_Chi_Minh';

const DATE_TIME = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
  timeZone: ZONE,
});

const DATE_ONLY = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  timeZone: ZONE,
});

const WEEKDAY = new Intl.DateTimeFormat('en-GB', {
  weekday: 'short',
  day: '2-digit',
  month: 'short',
  timeZone: ZONE,
});

export function When({
  at,
  mode = 'datetime',
  className = '',
}: {
  at: Date | string | null | undefined;
  mode?: 'datetime' | 'date' | 'weekday';
  className?: string;
}) {
  if (!at) return <span className={`text-gray-400 ${className}`}>—</span>;
  const date = at instanceof Date ? at : new Date(at);
  if (Number.isNaN(date.getTime())) {
    return <span className={`text-gray-400 ${className}`}>—</span>;
  }

  const formatter = mode === 'date' ? DATE_ONLY : mode === 'weekday' ? WEEKDAY : DATE_TIME;
  return (
    <time dateTime={date.toISOString()} className={`tabular ${className}`}>
      {formatter.format(date)}
    </time>
  );
}

/**
 * How long until, or how long since — in the coarsest unit that is still true.
 *
 * "3 h late" rather than "3 h 14 m late": at a counter the hours are the
 * decision and the minutes are noise. Past is returned with `late: true` so the
 * caller colours it, rather than this deciding what overdue looks like.
 */
export function describeGap(
  from: Date,
  to: Date,
): { text: string; late: boolean } {
  const ms = to.getTime() - from.getTime();
  const late = ms < 0;
  const minutes = Math.round(Math.abs(ms) / 60_000);

  if (minutes < 60) return { text: `${minutes} min`, late };
  const hours = Math.round(minutes / 60);
  if (hours < 48) return { text: `${hours} h`, late };
  return { text: `${Math.round(hours / 24)} d`, late };
}

export default When;
