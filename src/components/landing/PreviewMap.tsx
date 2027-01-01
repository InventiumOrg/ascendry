'use client';

import dynamic from 'next/dynamic';

import type { Pin } from '@/components/map/LocationMap';

/**
 * The landing page's map: a real one, of Đà Lạt.
 *
 * It used to be a grid of lines with dots laid on top at percentages, on the
 * reasoning that a marketing page drawing a fake city would be a lie. The
 * reasoning was right and the answer was wrong — the fix for a fake city is a
 * real one, not a blank field. So this is the same `LocationMap` the console
 * runs, the same OpenStreetMap tiles, framed on the city the first shops are in.
 *
 * What is sample here is the **fleet**, never the map. Six pins, one shop and
 * the five machines the list beside them names, so a plate in the list and a
 * dot on the map are the same machine — which the old drawing could not claim,
 * because its dots stood for nothing.
 *
 * Popups are off. They are the one part of `LocationMap` that writes English
 * prose in the file rather than reading it from `messages/*.json`, and this
 * page is translated end to end.
 */

const LocationMap = dynamic(() => import('@/components/map/LocationMap'), {
  ssr: false,
  loading: () => <div className="h-full min-h-[340px] w-full bg-gray-100 dark:bg-white/[0.03]" />,
});

/**
 * Real places in Đà Lạt, to about a block. They are landmarks rather than
 * doorways on purpose: nobody rents from these addresses, and a preview that
 * named a street number would be inventing a shop.
 */
const PREVIEW_PINS: Pin[] = [
  {
    id: 'shop',
    name: 'Ascendry · Chợ Đà Lạt',
    address: '',
    place: { at: [11.9427, 108.437], as: 'exact' },
    kind: 'station',
  },
  {
    id: 'm1',
    name: '59H2-337.90',
    address: '',
    place: { at: [11.9715, 108.4404], as: 'exact' },
    kind: 'vehicle',
    state: 'overdue',
  },
  {
    id: 'm2',
    name: '59P1-884.21',
    address: '',
    place: { at: [11.9085, 108.4545], as: 'exact' },
    kind: 'vehicle',
    state: 'overdue',
  },
  {
    id: 'm3',
    name: '59H1-204.77',
    address: '',
    place: { at: [11.955, 108.4414], as: 'exact' },
    kind: 'vehicle',
    state: 'reserved',
  },
  {
    id: 'm4',
    name: '59V3-119.08',
    address: '',
    place: { at: [11.9393, 108.444], as: 'exact' },
    kind: 'vehicle',
    state: 'rented',
  },
  {
    id: 'm5',
    name: '59K2-660.14',
    address: '',
    place: { at: [11.9426, 108.4538], as: 'exact' },
    kind: 'vehicle',
    state: 'rented',
  },
];

export default function PreviewMap({ note }: { note: string }) {
  return (
    /* The map fills the cell rather than standing at a fixed height, because
       the list beside it sets the row's height and a map that stopped short of
       it left a band of empty card under the tiles. Absolute inset rather than
       `h-full`: a percentage height needs a parent with a definite one, and on
       a narrow screen this cell has only the minimum below. */
    <div className="relative min-h-[340px]">
      <div className="absolute inset-0">
        <LocationMap pins={PREVIEW_PINS} height="100%" popups={false} />
      </div>
      {/* Above the tiles: the map is real, the fleet on it is not, and the
          reader is told which is which without having to click anything. */}
      <figcaption className="absolute bottom-3 left-3 z-10 max-w-[80%] rounded-md bg-white/95 px-2.5 py-1.5 text-[12px] text-gray-600 shadow-theme-sm dark:bg-gray-dark/95 dark:text-gray-400">
        {note}
      </figcaption>
    </div>
  );
}
