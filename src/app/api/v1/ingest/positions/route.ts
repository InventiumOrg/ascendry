/**
 * Where magnet tags will report.
 *
 * Built now and fed by the seeder, so the path a device will take is the path
 * the application already uses rather than one added in a hurry when hardware
 * arrives. See `src/lib/position-source.ts` for what a feed has to satisfy.
 *
 * Public to the middleware — a device has no session — and authorised by a
 * bearer token plus a tag that resolves to a vehicle. The tenant is taken from
 * that vehicle and never from the request.
 */

import { NextResponse } from 'next/server';

import {
  ingestConfigured,
  readReport,
  TAG_SOURCE,
  tokenAccepted,
} from '@/lib/position-source';
import { record, vehicleForTag } from '@/server/positions';

export async function POST(request: Request) {
  if (!ingestConfigured()) {
    // Said plainly: the door exists and nothing has the key yet.
    return NextResponse.json(
      { error: 'Position ingest is not configured on this deployment' },
      { status: 503 },
    );
  }

  const header = request.headers.get('authorization') ?? '';
  const presented = header.toLowerCase().startsWith('bearer ')
    ? header.slice(7).trim()
    : null;

  if (!tokenAccepted(presented)) {
    return NextResponse.json({ error: 'Bad token' }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const parsed = readReport(body);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.reason }, { status: 400 });
  }

  const vehicle = await vehicleForTag(parsed.report.tagId);
  if (!vehicle) {
    // Not 404: a tag nobody has fitted is an unauthorised device, and telling it
    // apart from a mistyped id is not this endpoint's job.
    return NextResponse.json({ error: 'Unknown tag' }, { status: 401 });
  }

  const id = await record(vehicle.tenantId, {
    vehicleId: vehicle.vehicleId,
    latitude: parsed.report.latitude,
    longitude: parsed.report.longitude,
    source: TAG_SOURCE,
    accuracyM: parsed.report.accuracyM,
    batteryPct: parsed.report.batteryPct,
    recordedAt: parsed.report.recordedAt,
  });

  if (id === null) {
    return NextResponse.json({ error: 'Coordinates refused' }, { status: 400 });
  }

  return NextResponse.json({ data: { recorded: id } }, { status: 201 });
}
