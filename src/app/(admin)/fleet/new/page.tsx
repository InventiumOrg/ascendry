import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { Metadata } from 'next';

import { Empty, Panel } from '@/components/common/Panel';
import { requireScreenPrincipal } from '@/lib/data-server';
import { canWrite } from '@/lib/roles';
import { listStations } from '@/server/stations';
import { listVehicleTypes } from '@/server/vehicles';

import VehicleForm from '../VehicleForm';

export const metadata: Metadata = { title: 'Add a machine · Ascendry' };

export default async function NewVehiclePage() {
  const principal = await requireScreenPrincipal();
  if (!canWrite(principal)) redirect('/fleet');

  const [types, stations] = await Promise.all([
    listVehicleTypes(principal),
    listStations(principal),
  ]);

  // Said plainly rather than shown as an empty select: a form whose two
  // required fields have nothing to choose is a dead end, not a form.
  if (types.length === 0 || stations.length === 0) {
    return (
      <div className="max-w-2xl space-y-5">
        <h1 className="text-title-sm font-semibold text-gray-900 dark:text-gray-100">
          Add a machine
        </h1>
        <Panel>
          <Empty
            what={
              types.length === 0 && stations.length === 0
                ? 'No types and no stations yet.'
                : types.length === 0
                  ? 'No vehicle types yet.'
                  : 'No stations yet.'
            }
            how="A machine has to belong to a station and be of some type, so those come first."
          />
          <div className="mt-4 flex justify-center gap-4">
            {stations.length === 0 && (
              <Link
                href="/stations"
                className="label-cap-sm text-brand-600 hover:underline dark:text-brand-300"
              >
                Add a station
              </Link>
            )}
            {types.length === 0 && (
              <Link
                href="/fleet/types"
                className="label-cap-sm text-brand-600 hover:underline dark:text-brand-300"
              >
                Add a type
              </Link>
            )}
          </div>
        </Panel>
      </div>
    );
  }

  return (
    <div className="max-w-3xl space-y-5">
      <header>
        <nav className="label-cap">
          <Link href="/fleet" className="hover:underline">
            Vehicles
          </Link>
        </nav>
        <h1 className="mt-1 text-title-sm font-semibold text-gray-900 dark:text-gray-100">
          Add a machine
        </h1>
      </header>
      <VehicleForm types={types} stations={stations} />
    </div>
  );
}
