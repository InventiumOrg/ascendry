import type { Metadata } from 'next';

import { ActionForm, Field, Submit, inputClass } from '@/components/common/ActionForm';
import { Empty, Panel } from '@/components/common/Panel';
import { When } from '@/components/common/When';
import { dropMember, saveMember } from '@/app/actions/fleet';
import { requireScreenPrincipal } from '@/lib/data-server';
import {
  ROLE_LABEL,
  ROLE_NOTE,
  ROLES,
  assignableRoles,
  canManageUsers,
  isStationRole,
} from '@/lib/roles';
import { listPartners } from '@/server/partners';
import { membersOf } from '@/server/principal';
import { listStations } from '@/server/stations';

export const metadata: Metadata = {
  title: 'People · Ascendry',
  description: 'Who can see what, and which stations they are assigned to.',
};

/**
 * Roles and assignments.
 *
 * Every role's note is printed beside it rather than kept in documentation,
 * because the cost of picking the wrong one is one operator reading another
 * station's trade, and whoever is doing the picking is not reading
 * documentation at that moment.
 *
 * Assignments are what make a station role mean anything: a `station_member`
 * with nothing assigned sees nothing, which the screen says in those words
 * rather than leaving the reader to discover it.
 */
export default async function PeoplePage() {
  const principal = await requireScreenPrincipal();
  const [members, stations, partners] = await Promise.all([
    membersOf(principal),
    listStations(principal),
    listPartners(principal),
  ]);

  const manages = canManageUsers(principal);
  const allowed = assignableRoles(principal);

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-title-sm font-semibold text-gray-900 dark:text-gray-100">People</h1>
        <p className="mt-1 max-w-prose text-sm text-gray-600 dark:text-gray-400">
          {manages
            ? 'Scoping is enforced in the queries, not in the screens: a station member cannot reach another station’s rentals through the API either.'
            : 'Only an admin changes roles. You can see who is here.'}
        </p>
      </header>

      <Panel title="The roles" note="What each one can reach.">
        <dl className="grid gap-x-6 gap-y-3.5 sm:grid-cols-2 lg:grid-cols-3">
          {ROLES.map((role) => (
            <div key={role}>
              <dt className="label-cap-sm font-medium text-gray-900 dark:text-white">
                {ROLE_LABEL[role]}
              </dt>
              <dd className="mt-1 text-theme-xs text-gray-600 dark:text-gray-400">
                {ROLE_NOTE[role]}
              </dd>
            </div>
          ))}
        </dl>
      </Panel>

      <Panel title="Who is here" flush>
        {members.length === 0 ? (
          <Empty
            what="Nobody yet."
            how="A person appears here the first time they sign in to this business."
          />
        ) : (
          <ul className="divide-y divide-gray-100 dark:divide-gray-800/60">
            {members.map((member) => {
              const stationRole = member.role !== null && isStationRole(member.role);
              const needsStations = stationRole && member.stationIds.length === 0;
              const needsPartner =
                member.role === 'partner' && member.partnerIds.length === 0;

              return (
                <li key={member.id} className="px-5 py-4">
                  <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
                    <div className="min-w-0">
                      <p className="text-theme-sm font-medium text-gray-900 dark:text-white">
                        {member.displayName || (
                          <span className="font-mono text-theme-xs text-gray-600 dark:text-gray-400">
                            {member.userId}
                          </span>
                        )}
                        {member.role === null ? (
                          <span className="ml-2 label-cap !text-error-600 dark:!text-error-300">
                            unknown role &ldquo;{member.storedRole}&rdquo;
                          </span>
                        ) : (
                          <span className="ml-2 label-cap">{ROLE_LABEL[member.role]}</span>
                        )}
                      </p>
                      <p className="mt-0.5 font-mono text-[11px] text-gray-500 tabular dark:text-gray-400">
                        joined <When at={member.createdAt} mode="date" />
                      </p>
                      <p className="mt-1 text-theme-xs text-gray-600 dark:text-gray-400">
                        {member.role === null ? (
                          <span className="text-error-600 dark:text-error-300">
                            This row&rsquo;s role is not one Ascendry knows, so this person
                            cannot sign in at all. Set a role to repair it.
                          </span>
                        ) : member.role === 'admin' ? (
                          'Every station, every rental, all the money.'
                        ) : needsStations ? (
                          <span className="text-orange-600 dark:text-orange-300">
                            No station assigned — this person can see nothing.
                          </span>
                        ) : needsPartner ? (
                          <span className="text-orange-600 dark:text-orange-300">
                            No partner assigned — this person can see nothing.
                          </span>
                        ) : (
                          <>
                            {member.stationIds.length > 0 && (
                              <>
                                {stations
                                  .filter((s) => member.stationIds.includes(s.id))
                                  .map((s) => s.name)
                                  .join(', ')}
                              </>
                            )}
                            {member.partnerIds.length > 0 && (
                              <>
                                {member.stationIds.length > 0 && ' · '}
                                speaks for{' '}
                                {partners
                                  .filter((p) => member.partnerIds.includes(p.id))
                                  .map((p) => p.name)
                                  .join(', ')}
                              </>
                            )}
                          </>
                        )}
                      </p>
                    </div>

                    {manages && (
                      <div className="flex shrink-0 items-start gap-2">
                        <details>
                          <summary className="label-cap-sm cursor-pointer select-none border border-gray-300 px-3 py-2 font-medium hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-white/5">
                            Change
                          </summary>
                          <ActionForm action={saveMember} className="mt-3 w-72">
                            <input type="hidden" name="membershipId" value={member.id} />
                            <div className="space-y-3.5">
                              <Field
                                label="Role"
                                hint="Changing the shape of a role clears assignments it cannot use."
                              >
                                <select
                                  name="role"
                                  defaultValue={member.role ?? 'station_member'}
                                  className={inputClass}
                                >
                                  {allowed.map((role) => (
                                    <option key={role} value={role}>
                                      {ROLE_LABEL[role]}
                                    </option>
                                  ))}
                                </select>
                              </Field>

                              <fieldset>
                                <legend className="label-cap">Stations</legend>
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
                                        defaultChecked={member.stationIds.includes(station.id)}
                                      />
                                      <span>{station.name}</span>
                                    </label>
                                  ))}
                                </div>
                              </fieldset>

                              {partners.length > 0 && (
                                <fieldset>
                                  <legend className="label-cap">Speaks for</legend>
                                  <div className="mt-1.5 space-y-1">
                                    {partners.map((partner) => (
                                      <label
                                        key={partner.id}
                                        className="flex items-center gap-2 text-theme-sm text-gray-800 dark:text-gray-200"
                                      >
                                        <input
                                          type="checkbox"
                                          name="partnerIds"
                                          value={partner.id}
                                          defaultChecked={member.partnerIds.includes(partner.id)}
                                        />
                                        <span>{partner.name}</span>
                                      </label>
                                    ))}
                                  </div>
                                </fieldset>
                              )}

                              <Submit busy="Saving…">Save</Submit>
                            </div>
                          </ActionForm>
                        </details>

                        <ActionForm action={dropMember}>
                          <input type="hidden" name="membershipId" value={member.id} />
                          <Submit
                            tone="danger"
                            busy="Removing…"
                            confirm="Remove this person from the business? They lose access immediately. The owner cannot be removed."
                          >
                            Remove
                          </Submit>
                        </ActionForm>
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>

      <Panel title="How somebody joins">
        <p className="max-w-prose text-theme-sm text-gray-700 dark:text-gray-300">
          Ascendry does not send invitations. A person signs up with their own
          account, and the first time they reach a signed-in screen a membership
          is created for them. Set their role here afterwards — until you do,
          they are a station member with no station, which means they see nothing.
        </p>
      </Panel>
    </div>
  );
}
