import { exactPlace, placeOf } from '@/lib/places';
import type { Station } from '@/server/stations';
import type { Vehicle } from '@/server/vehicles';

import type { Pin, PinState } from './LocationMap';

/**
 * Turn rows into pins, and say which rows could not become one.
 *
 * Returned as a pair rather than a filtered list, because the rows that drop
 * out are the interesting ones: a station absent from a map of stations reads as
 * "we have two", and the panel needs the names to say otherwise.
 */
export function stationPins(stations: Station[]): { pins: Pin[]; unplaced: string[] } {
  const pins: Pin[] = [];
  const unplaced: string[] = [];

  for (const station of stations) {
    // A surveyed yard beats the middle of its ward.
    const place = exactPlace(station.latitude, station.longitude) ?? placeOf(station);
    if (!place) {
      unplaced.push(station.name);
      continue;
    }
    pins.push({
      id: `s-${station.id}`,
      name: station.name,
      address: [station.address, station.ward, station.district, station.city]
        .filter(Boolean)
        .join(', '),
      place,
      kind: 'station',
    });
  }

  return { pins, unplaced };
}

const STATE: Record<string, PinState> = {
  available: 'available',
  reserved: 'reserved',
  rented: 'rented',
  maintenance: 'maintenance',
  in_transit: 'other',
  retired: 'other',
};

/**
 * Pins for machines, placed only from the position ledger.
 *
 * A vehicle with no reading is **unplaced**, never drawn at its station: its
 * home station is where it belongs, not where it is, and a pin on the yard for a
 * scooter nobody has seen for a week would be a claim the ledger does not make.
 */
export function vehiclePins(
  vehicles: Vehicle[],
  provenanceOf: (vehicle: Vehicle) => string,
): { pins: Pin[]; unplaced: string[] } {
  const pins: Pin[] = [];
  const unplaced: string[] = [];

  for (const vehicle of vehicles) {
    const place = exactPlace(vehicle.latitude, vehicle.longitude);
    const label = vehicle.plate ?? `${vehicle.typeName} #${vehicle.id}`;
    if (!place) {
      unplaced.push(label);
      continue;
    }
    pins.push({
      id: `v-${vehicle.id}`,
      name: label,
      address: `${vehicle.typeName} · ${vehicle.stationName}`,
      place,
      kind: 'vehicle',
      state: STATE[vehicle.status] ?? 'other',
      provenance: provenanceOf(vehicle),
    });
  }

  return { pins, unplaced };
}
