import Link from 'next/link';
import type { Metadata } from 'next';

import { ActionForm, Field, Submit, inputClass } from '@/components/common/ActionForm';
import { Money } from '@/components/common/Money';
import { Empty, Panel, Readout } from '@/components/common/Panel';
import { savePartner } from '@/app/actions/fleet';
import { requireScreenPrincipal } from '@/lib/data-server';
import { canWrite } from '@/lib/roles';
import { listPartners } from '@/server/partners';
import { listStations } from '@/server/stations';

export const metadata: Metadata = {
  title: 'Partners · Ascendry',
  description: 'Hotels and homestays that book for their guests.',
};

/**
 * The partner channel: hotels and homestays that can see stock and book for a guest.
 *
 * Commission is stored in basis points and shown as a percentage, because a
 * commission of 12.5% held as a float eventually pays somebody a cent less than
 * they were promised and nobody can explain why.
 *
 * It is earned on rental revenue and never on the deposit — stated here, since a
 * partner looking at a large deposit would otherwise reasonably expect a cut.
 */
export default async function PartnersPage() {
  const principal = await requireScreenPrincipal();
  const [partners, stations] = await Promise.all([
    listPartners(principal),
    listStations(principal),
  ]);

  const writes = canWrite(principal);
  const referrals = partners.reduce((sum, p) => sum + p.referrals, 0);
  const commission = partners.reduce((sum, p) => sum + p.commissionCents, 0);

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-title-sm font-semibold text-gray-900 dark:text-gray-100">Partners</h1>
        <p className="mt-1 max-w-prose text-sm text-gray-600 dark:text-gray-400">
          A partner sees availability at the stations you link them to, and can
          place a rental for a guest. They see their own referrals and nothing
          else — not your fleet, not your money, not another partner&rsquo;s
          bookings.
        </p>
      </header>

      <Panel title="The channel">
        <div className="grid grid-cols-2 gap-6 sm:grid-cols-4">
          <Readout
            label="Partners"
            value={partners.length}
            against={`${partners.filter((p) => p.stationIds.length > 0).length} linked to a station`}
          />
          <Readout label="Rentals referred" value={referrals} against="all time" />
          <Readout
            label="Commission earned"
            value={<Money cents={commission} short />}
            against="on revenue, never on deposits"
          />
          <Readout
            label="Unlinked"
            value={partners.filter((p) => p.stationIds.length === 0).length}
            against="these can see nothing at all"
            state={partners.every((p) => p.stationIds.length > 0) ? 'good' : 'warn'}
          />
        </div>
      </Panel>

      <div className="grid gap-5 lg:grid-cols-3">
        <Panel title="Who they are" className="lg:col-span-2" flush>
          {partners.length === 0 ? (
            <Empty
              what="No partners."
              how="Add a hotel or homestay, link it to the stations it should draw from, and give somebody there the partner role under People."
            />
          ) : (
            <ul className="divide-y divide-gray-100 dark:divide-gray-800/60">
              {partners.map((partner) => (
                <li key={partner.id} className="px-5 py-4">
                  <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
                    <div className="min-w-0">
                      <p className="text-theme-sm font-medium text-gray-900 dark:text-white">
                        {partner.name}
                        <span className="ml-2 label-cap">{partner.kind}</span>
                      </p>
                      <p className="mt-0.5 text-theme-xs text-gray-600 dark:text-gray-400">
                        {partner.contactName && `${partner.contactName} · `}
                        {partner.phone && (
                          <a
                            href={`tel:${partner.phone}`}
                            className="font-mono text-brand-600 hover:underline dark:text-brand-300"
                          >
                            {partner.phone}
                          </a>
                        )}
                        {partner.email && ` · ${partner.email}`}
                      </p>
                      <p className="mt-1 text-theme-xs text-gray-600 dark:text-gray-400">
                        {partner.stationNames.length > 0 ? (
                          <>Draws from {partner.stationNames.join(', ')}</>
                        ) : (
                          <span className="text-orange-600 dark:text-orange-300">
                            Linked to no station — they can see nothing
                          </span>
                        )}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="label-cap">Commission</div>
                      <div className="mt-0.5 font-mono text-theme-sm font-semibold tabular text-gray-900 dark:text-white">
                        {(partner.commissionBps / 100).toFixed(2)}%
                      </div>
                      <div className="mt-0.5 font-mono text-[11px] text-gray-500 tabular dark:text-gray-400">
                        {partner.referrals} referred ·{' '}
                        <Money cents={partner.commissionCents} /> earned
                      </div>
                    </div>
                  </div>

                  {writes && (
                    <details className="mt-3">
                      <summary className="label-cap cursor-pointer select-none hover:underline">
                        Edit
                      </summary>
                      <ActionForm action={savePartner} className="mt-3">
                        <input type="hidden" name="partnerId" value={partner.id} />
                        <div className="grid gap-x-5 gap-y-3.5 sm:grid-cols-2">
                          <Field label="Name">
                            <input
                              type="text"
                              name="name"
                              required
                              defaultValue={partner.name}
                              className={inputClass}
                            />
                          </Field>
                          <Field label="Kind">
                            <select
                              name="kind"
                              defaultValue={partner.kind}
                              className={inputClass}
                            >
                              <option value="hotel">Hotel</option>
                              <option value="homestay">Homestay</option>
                            </select>
                          </Field>
                          <Field label="Contact">
                            <input
                              type="text"
                              name="contactName"
                              defaultValue={partner.contactName}
                              className={inputClass}
                            />
                          </Field>
                          <Field label="Phone">
                            <input
                              type="tel"
                              name="phone"
                              defaultValue={partner.phone}
                              className={inputClass}
                            />
                          </Field>
                          <Field label="Email">
                            <input
                              type="email"
                              name="email"
                              defaultValue={partner.email}
                              className={inputClass}
                            />
                          </Field>
                          <Field label="Commission (%)">
                            <input
                              type="number"
                              name="commissionPct"
                              min={0}
                              max={100}
                              step="0.01"
                              defaultValue={(partner.commissionBps / 100).toFixed(2)}
                              className={inputClass}
                            />
                          </Field>
                          <Field label="Address" className="sm:col-span-2">
                            <input
                              type="text"
                              name="address"
                              defaultValue={partner.address}
                              className={inputClass}
                            />
                          </Field>
                          <fieldset className="sm:col-span-2">
                            <legend className="label-cap">Stations they draw from</legend>
                            <div className="mt-1.5 space-y-1">
                              {stations.map((station) => (
                                <label
                                  key={station.id}
                                  className="flex items-center gap-2 text-theme-sm text-gray-800 dark:text-gray-200"
                                >
                                  <input
                                    type="checkbox"
                                    name="stationIds"
                                    value={station.id}
                                    defaultChecked={partner.stationIds.includes(station.id)}
                                  />
                                  <span>{station.name}</span>
                                </label>
                              ))}
                            </div>
                          </fieldset>
                        </div>
                        <div className="mt-4">
                          <Submit busy="Saving…">Save</Submit>
                        </div>
                      </ActionForm>
                    </details>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Panel>

        {writes && (
          <Panel
            title="Add a partner"
            note="Give somebody there the partner role under People so they can sign in."
          >
            <ActionForm action={savePartner}>
              <div className="space-y-3.5">
                <Field label="Name">
                  <input
                    type="text"
                    name="name"
                    required
                    className={inputClass}
                    placeholder="Hotel Continental"
                  />
                </Field>
                <Field label="Kind">
                  <select name="kind" className={inputClass} defaultValue="hotel">
                    <option value="hotel">Hotel</option>
                    <option value="homestay">Homestay</option>
                  </select>
                </Field>
                <Field label="Contact">
                  <input type="text" name="contactName" className={inputClass} />
                </Field>
                <Field label="Phone">
                  <input type="tel" name="phone" className={inputClass} />
                </Field>
                <Field label="Email">
                  <input type="email" name="email" className={inputClass} />
                </Field>
                <Field label="Address">
                  <input type="text" name="address" className={inputClass} />
                </Field>
                <Field
                  label="Commission (%)"
                  hint="Earned on rental revenue only. Deposits are the guest's money."
                >
                  <input
                    type="number"
                    name="commissionPct"
                    min={0}
                    max={100}
                    step="0.01"
                    defaultValue="10"
                    className={inputClass}
                  />
                </Field>
                <fieldset>
                  <legend className="label-cap">Stations they draw from</legend>
                  {stations.length === 0 ? (
                    <p className="mt-1.5 text-theme-xs text-gray-500 dark:text-gray-400">
                      No stations yet.{' '}
                      <Link href="/stations" className="text-brand-600 hover:underline">
                        Add one
                      </Link>{' '}
                      first, or they will see nothing.
                    </p>
                  ) : (
                    <div className="mt-1.5 space-y-1">
                      {stations.map((station) => (
                        <label
                          key={station.id}
                          className="flex items-center gap-2 text-theme-sm text-gray-800 dark:text-gray-200"
                        >
                          <input type="checkbox" name="stationIds" value={station.id} />
                          <span>{station.name}</span>
                        </label>
                      ))}
                    </div>
                  )}
                </fieldset>
                <Submit busy="Adding…">Add partner</Submit>
              </div>
            </ActionForm>
          </Panel>
        )}
      </div>
    </div>
  );
}
