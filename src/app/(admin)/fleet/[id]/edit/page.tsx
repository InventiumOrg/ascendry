import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { requireScreenPrincipal } from '@/lib/data-server';
import { canWrite } from '@/lib/roles';
import { listStations } from '@/server/stations';
import { getVehicle, listVehicleTypes } from '@/server/vehicles';

import VehicleForm from '../../VehicleForm';

export const metadata: Metadata = { title: 'Edit machine · Ascendry' };

export default async function EditVehiclePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const principal = await requireScreenPrincipal();
  const { id } = await params;
  const vehicleId = Number(id);
  if (!Number.isFinite(vehicleId)) notFound();
  if (!canWrite(principal)) redirect(`/fleet/${vehicleId}`);
  const t = await getTranslations('admin.fleet');

  const [vehicle, types, stations] = await Promise.all([
    getVehicle(principal, vehicleId),
    listVehicleTypes(principal),
    listStations(principal),
  ]);
  if (!vehicle) notFound();

  return (
    <div className="max-w-3xl space-y-5">
      <header>
        <nav className="label-cap">
          <Link href="/fleet" className="hover:underline">
            {t('heading')}
          </Link>
          {' · '}
          <Link href={`/fleet/${vehicle.id}`} className="hover:underline">
            {vehicle.plate ?? `#${vehicle.id}`}
          </Link>
        </nav>
        <h1 className="mt-1 text-title-sm font-semibold text-gray-900 dark:text-gray-100">
          {t('edit.heading', { name: vehicle.plate ?? `${vehicle.typeName} #${vehicle.id}` })}
        </h1>
      </header>
      <VehicleForm vehicle={vehicle} types={types} stations={stations} />
    </div>
  );
}
