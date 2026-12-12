/**
 * Authored sample data for the landing record.
 *
 * One fictional station, written for this page. It is not customer data and it
 * is not read from the database: the landing is a public page and says so on
 * its own sheet. No price, customer, testimonial or benchmark is asserted
 * anywhere, because none exist.
 *
 * The quantity the record tracks is **machines free to rent at one station**.
 * A hand-out draws it down, a return puts it back, and a scooter going off the
 * road takes one out of play without any rental having touched it — which is
 * exactly the reading an owner cannot get by counting rentals.
 */

export type StateWord = 'in-band' | 'at-bound' | 'below-par' | 'no-par' | 'out-of-play';

export const STATE_LABEL: Record<StateWord, string> = {
  'in-band': 'In band',
  'at-bound': 'At bound',
  'below-par': 'Below par',
  'no-par': 'No par set',
  'out-of-play': 'Not trading',
};

/** The band this station wants to keep free through the day. */
export const SHIFT_PAR = { min: 4.0, max: 9.0 };

const FREE = [11, 10, 9, 8, 6, 5, 4, 3];
const TIMES = ['07:00', '08:20', '09:05', '10:40', '12:15', '14:30', '16:10', '17:45'];

export type ShiftRow = {
  n: string;
  time: string;
  event: string;
  detail: string;
  drawn: string;
  after: string;
  posted: string;
  state: StateWord;
  series: { t: string; v: number }[] | null;
};

const running = (i: number) =>
  i === 0 ? null : FREE.slice(0, i + 1).map((v, k) => ({ t: TIMES[k], v }));

export const SHIFT_ROWS: ShiftRow[] = [
  { n: '01', time: '07:00', event: 'Station open', detail: '14 machines parked, 3 off the road', drawn: '—', after: '11 free', posted: '—', state: 'in-band', series: running(0) },
  { n: '02', time: '08:20', event: 'Handed out · 59F1-234.56', detail: 'Honda Vision 110 · 3 days · licence A1 verified', drawn: '1', after: '10 free', posted: '$21.00', state: 'in-band', series: running(1) },
  { n: '03', time: '09:05', event: 'Delivered · 59H2-881.04', detail: 'guest at Hotel Continental · inside the free zone', drawn: '1', after: '9 free', posted: '$14.00', state: 'in-band', series: running(2) },
  { n: '04', time: '10:40', event: 'Off the road · 59F1-104.77', detail: 'front brake binding · workshop job opened', drawn: '1', after: '8 free', posted: '—', state: 'in-band', series: running(3) },
  { n: '05', time: '12:15', event: 'Handed out ×2 · walk-in', detail: 'ID held at the counter as collateral', drawn: '2', after: '6 free', posted: '$34.00', state: 'in-band', series: running(4) },
  { n: '06', time: '14:30', event: 'Returned · 59F1-910.22', detail: '4 h late · fee capped at one day’s rate', drawn: '−1', after: '5 free', posted: '$9.00', state: 'in-band', series: running(5) },
  { n: '07', time: '16:10', event: 'Handed out ×2 · pre-paid online', detail: 'documents verified from uploads, no paper taken', drawn: '2', after: '4 free', posted: '$42.00', state: 'at-bound', series: running(6) },
  { n: '08', time: '17:45', event: 'Handed out · 59H2-337.90', detail: 'par crossed on this row', drawn: '1', after: '3 free', posted: '$19.00', state: 'below-par', series: running(7) },
];

/** What one booking is actually made of, priced line by line. */
export const RECIPE_LINES = [
  { n: '1', ingredient: 'Honda Vision 110 · 3 days', per: '$7.00 / day', drawn: '$21.00', after: '3 free', state: 'below-par' as StateWord },
  { n: '2', ingredient: 'Delivery · within 2.5 km', per: 'free zone', drawn: '$0.00', after: 'zone 1', state: 'in-band' as StateWord },
  { n: '3', ingredient: 'Helmets', per: '2 ea', drawn: '2 ea', after: '—', state: 'no-par' as StateWord },
  { n: '4', ingredient: 'Deposit held', per: '$150.00', drawn: '$150.00', after: 'returnable', state: 'in-band' as StateWord },
  { n: '5', ingredient: 'Late fee, if it runs over', per: '$0.75 / h', drawn: '—', after: 'capped daily', state: 'in-band' as StateWord },
];

const days = (vals: number[]) => vals.map((v, i) => ({ t: `d${i + 1}`, v }));

export const FOURTEEN_DAYS = days([9, 8, 7, 9, 6, 5, 6, 5, 4, 4, 5, 4, 3, 3]);
export const FOURTEEN_DAY_PAR = { min: 4, max: 10 };

export const OUTLETS = [
  { name: 'District 1', district: 'Bến Nghé', pos: '14 parked', onHand: '3 free', drawn: '9 out', posted: '$1,164.00', state: 'below-par' as StateWord, par: FOURTEEN_DAY_PAR, series: FOURTEEN_DAYS },
  { name: 'Thảo Điền', district: 'District 2', pos: '12 parked', onHand: '7 free', drawn: '5 out', posted: '$702.00', state: 'in-band' as StateWord, par: { min: 4, max: 11 }, series: days([10, 9, 9, 11, 8, 7, 9, 8, 7, 8, 7, 7, 7, 7]) },
  { name: 'Thủ Đức', district: 'District 9', pos: '0 parked', onHand: '—', drawn: '—', posted: '—', state: 'out-of-play' as StateWord, par: undefined, series: null },
];

export const FIELDS: [string, string][] = [
  ['Station', 'District 1 · Bến Nghé'],
  ['Date', '2026-12-12'],
  ['Open', '07:00 — 19:00'],
  ['Tracked quantity', 'Machines free to rent'],
  ['Par / out', '4 / 0 machines'],
];

export const TOTALS: [string, string][] = [
  ['Rentals handed out', '9'],
  ['Revenue posted', '$1,164.00'],
  ['Position readings', '318'],
  ['Rows below par at close', '1'],
];
