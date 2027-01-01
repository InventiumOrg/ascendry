'use client';

import 'leaflet/dist/leaflet.css';

import L from 'leaflet';
import { useMemo } from 'react';
import {
  CircleMarker,
  MapContainer,
  Polyline,
  Popup,
  TileLayer,
  Tooltip,
} from 'react-leaflet';

import { PRECISION_WORD, type Place } from '@/lib/places';

/**
 * Recorded locations on a real map.
 *
 * Pins are circles drawn by Leaflet rather than image markers, so there is no
 * icon asset to load and nothing to break when Leaflet cannot find its default
 * marker sprite — a standard failure of Leaflet under a bundler.
 *
 * Two kinds of place sit on one map and have to stay apart at a glance: a
 * station is a fixed point the business owns, a vehicle is a machine that moves.
 * Station is the brand teal and the larger circle; a machine is smaller and
 * coloured by what it is doing — out with a customer, waiting, or off the road.
 *
 * Every vehicle pin carries its **provenance** in the popup: where the position
 * came from and how old it is. A seeded point and a tag's reading are different
 * kinds of claim, and a map that drew them identically would be the one lie
 * this product cannot afford.
 */

export type PinState =
  | 'available'
  | 'reserved'
  | 'rented'
  | 'overdue'
  | 'maintenance'
  | 'other';

export type Pin = {
  id: string;
  name: string;
  /** The address or station as recorded, so the pin can be checked against it. */
  address: string;
  place: Place;
  kind: 'station' | 'vehicle';
  /** Vehicles only: what it is doing, which decides the colour. */
  state?: PinState;
  /** Vehicles only: `source · age`, printed in the popup verbatim. */
  provenance?: string;
};

const STYLE = {
  // A pin takes the colour its state carries on every other surface: a machine
  // free to rent is the same green as a "free" badge, one that is out is the
  // indigo of a rental in progress, one in the shop is the red of a problem
  // somebody is supposed to act on. A station is darker and larger because it
  // is infrastructure, not a machine with a state.
  station: { radius: 9, color: '#3d41b0', fillColor: '#3d41b0', fillOpacity: 0.85 },
  rented: { radius: 6, color: '#4a4fd0', fillColor: '#5a5fe0', fillOpacity: 0.9 },
  // Out and past its due time. The same red a late rental carries in a list,
  // because a machine nobody has brought back is the one thing on this map
  // somebody is supposed to act on today.
  overdue: { radius: 6, color: '#dc2626', fillColor: '#dc2626', fillOpacity: 0.9 },
  available: { radius: 5, color: '#16a34a', fillColor: '#ffffff', fillOpacity: 0.95 },
  reserved: { radius: 5, color: '#d97706', fillColor: '#fcf3e0', fillOpacity: 0.95 },
  maintenance: { radius: 6, color: '#dc2626', fillColor: '#dc2626', fillOpacity: 0.55 },
  other: { radius: 5, color: '#8592a3', fillColor: '#ffffff', fillOpacity: 0.9 },
} as const;

function styleFor(pin: Pin) {
  if (pin.kind === 'station') return STYLE.station;
  return STYLE[pin.state ?? 'other'] ?? STYLE.other;
}

export default function LocationMap({
  pins,
  trail,
  height = 380,
  popups = true,
}: {
  pins: Pin[];
  /**
   * One machine's path, oldest first. Drawn as a line through the readings it
   * actually has — never interpolated onto roads, because the ledger holds
   * points and a route drawn between them would be invention.
   */
  trail?: [number, number][];
  /**
   * Pixels, or any CSS length. `'100%'` lets the map fill a box something else
   * has sized — a grid cell whose height is set by the list beside it, say.
   */
  height?: number | string;
  /**
   * Whether a pin opens a popup when it is clicked.
   *
   * On every console screen it does: the popup is where a pin admits how it was
   * placed. The landing page turns it off, because the popup's own words
   * (`PRECISION_WORD`, "Pin at …") are English literals in this file, and a
   * page that is translated end to end cannot open an English card on click.
   * A map whose pins are labelled sample has no provenance to confess anyway.
   */
  popups?: boolean;
}) {
  /**
   * The frame is fitted to the pins, so one city of stations fills the map and
   * two cities apart still both fit. With a single pin there is no extent to
   * fit, so it falls back to a close zoom on that pin.
   */
  const bounds = useMemo(() => {
    const points = [...pins.map((p) => p.place.at), ...(trail ?? [])];
    if (points.length === 0) return null;
    return L.latLngBounds(points);
  }, [pins, trail]);

  if (pins.length === 0 && !(trail && trail.length > 0)) return null;

  const single = pins.length === 1 && !trail?.length ? pins[0].place.at : null;

  return (
    <div className="relative" style={{ height }}>
      <MapContainer
        bounds={bounds ?? undefined}
        boundsOptions={{ padding: [40, 40], maxZoom: 15 }}
        center={single ?? undefined}
        zoom={single ? 14 : undefined}
        scrollWheelZoom={false}
        className="h-full w-full"
        // Tiles sit under the page's own chrome, never over a dropdown.
        style={{ zIndex: 0 }}
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          maxZoom={19}
        />

        {trail && trail.length > 1 && (
          <Polyline
            positions={trail}
            pathOptions={{ color: '#5a5fe0', weight: 2, opacity: 0.75, dashArray: '4 4' }}
          />
        )}

        {pins.map((pin) => {
          const style = styleFor(pin);
          return (
            <CircleMarker
              key={pin.id}
              center={pin.place.at}
              pathOptions={style}
              radius={style.radius}
            >
              <Tooltip direction="top" offset={[0, -6]}>
                {pin.name}
              </Tooltip>
              {popups && (
                <Popup>
                  <span className="block text-[13px] font-semibold">{pin.name}</span>
                  {pin.address && (
                    <span className="mt-0.5 block text-[12px] text-gray-600">
                      {pin.address}
                    </span>
                  )}
                  {/* The pin's honesty, on the pin. */}
                  <span className="mt-1 block text-[11px] text-gray-500">
                    Pin at {PRECISION_WORD[pin.place.as]}
                    {pin.provenance ? ` · ${pin.provenance}` : ''}
                  </span>
                </Popup>
              )}
            </CircleMarker>
          );
        })}
      </MapContainer>
    </div>
  );
}
