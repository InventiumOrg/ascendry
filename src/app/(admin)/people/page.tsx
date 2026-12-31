import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { ActionForm, Field, Submit, inputClass } from '@/components/common/ActionForm';
import { Empty, Panel } from '@/components/common/Panel';
import { When } from '@/components/common/When';
import {
  dropMember,
  invitePerson,
  saveMember,
  syncPeople,
  withdrawInvitation,
} from '@/app/actions/fleet';
import { requireScreenPrincipal } from '@/lib/data-server';
import { ROLES, assignableRoles, canManageUsers, isStationRole } from '@/lib/roles';
import { listPartners } from '@/server/partners';
import { hasOrganization, pendingInvitations } from '@/server/organizations';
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
  const t = await getTranslations('admin.people');
  const tRole = await getTranslations('admin.roles.label');
  const tRoleNote = await getTranslations('admin.roles.note');
  const [members, stations, partners, invitations, organised] = await Promise.all([
    membersOf(principal),
    listStations(principal),
    listPartners(principal),
    pendingInvitations(principal),
    hasOrganization(principal),
  ]);

  const manages = canManageUsers(principal);
  const allowed = assignableRoles(principal);
  // A partner is not staff of the rental business, so they are not invited into
  // its organization. They are added under Partners, with their own contact.
  const invitable = allowed.filter((role) => role !== 'partner');

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-title-sm font-semibold text-gray-900 dark:text-gray-100">
          {t('heading')}
        </h1>
        <p className="mt-1 max-w-prose text-sm text-gray-600 dark:text-gray-400">
          {manages ? t('introManages') : t('introReadOnly')}
        </p>
      </header>

      <Panel title={t('rolesTitle')} note={t('rolesNote')}>
        <dl className="grid gap-x-6 gap-y-3.5 sm:grid-cols-2 lg:grid-cols-3">
          {ROLES.map((role) => (
            <div key={role}>
              <dt className="label-cap-sm font-medium text-gray-900 dark:text-white">
                {tRole(role)}
              </dt>
              <dd className="mt-1 text-theme-xs text-gray-600 dark:text-gray-400">
                {tRoleNote(role)}
              </dd>
            </div>
          ))}
        </dl>
      </Panel>

      {manages && (
        <Panel
          title={t('addTitle')}
          note={organised ? t('addNote') : t('addNoteUnavailable')}
        >
          {organised ? (
            <ActionForm action={invitePerson} className="max-w-xl">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label={t('emailLabel')} className="sm:col-span-2">
                  <input
                    type="email"
                    name="email"
                    required
                    autoComplete="off"
                    placeholder={t('emailPlaceholder')}
                    className={inputClass}
                  />
                </Field>
                <Field label={t('nameLabel')} hint={t('nameHint')}>
                  <input type="text" name="displayName" className={inputClass} />
                </Field>
                <Field label={t('roleLabel')} hint={t('roleHint')}>
                  <select name="role" defaultValue="station_member" className={inputClass}>
                    {invitable.map((role) => (
                      <option key={role} value={role}>
                        {tRole(role)}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
              <div className="mt-4">
                <Submit>{t('sendInvitation')}</Submit>
              </div>
            </ActionForm>
          ) : (
            <Empty what={t('noOrgWhat')} how={t('noOrgHow')} />
          )}
        </Panel>
      )}

      {manages && organised && (
        <Panel
          title={t('invitedTitle')}
          note={t('invitedNote')}
          flush
        >
          {invitations.length === 0 ? (
            <Empty what={t('noInvitationWhat')} how={t('noInvitationHow')} />
          ) : (
            <ul className="divide-y divide-gray-200 dark:divide-gray-800">
              {invitations.map((invitation) => (
                <li
                  key={invitation.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-theme-sm font-medium text-gray-900 dark:text-gray-100">
                      {invitation.emailAddress}
                    </p>
                    <p className="mt-0.5 text-theme-xs text-gray-500 dark:text-gray-400">
                      {t.rich(
                        invitation.displayName ? 'invitationLineNamed' : 'invitationLine',
                        {
                          role: tRole(invitation.role),
                          name: invitation.displayName ?? '',
                          when: () => <When at={invitation.createdAt} />,
                        },
                      )}
                    </p>
                  </div>
                  <ActionForm action={withdrawInvitation}>
                    <input type="hidden" name="invitationId" value={invitation.id} />
                    <Submit
                      tone="quiet"
                      confirm={t('withdrawConfirm', { email: invitation.emailAddress })}
                    >
                      {t('withdraw')}
                    </Submit>
                  </ActionForm>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      )}

      <Panel title={t('rosterTitle')} flush>
        {members.length === 0 ? (
          <Empty what={t('rosterEmptyWhat')} how={t('rosterEmptyHow')} />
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
                            {t('unknownRole', { stored: member.storedRole })}
                          </span>
                        ) : (
                          <span className="ml-2 label-cap">{tRole(member.role)}</span>
                        )}
                      </p>
                      <p className="mt-0.5 font-mono text-[11px] text-gray-500 tabular dark:text-gray-400">
                        {t.rich('joined', {
                          when: () => <When at={member.createdAt} mode="date" />,
                        })}
                      </p>
                      <p className="mt-1 text-theme-xs text-gray-600 dark:text-gray-400">
                        {member.role === null ? (
                          <span className="text-error-600 dark:text-error-300">
                            {t('unknownRoleNote')}
                          </span>
                        ) : member.role === 'admin' ? (
                          t('adminNote')
                        ) : needsStations ? (
                          <span className="text-orange-600 dark:text-orange-300">
                            {t('needsStations')}
                          </span>
                        ) : needsPartner ? (
                          <span className="text-orange-600 dark:text-orange-300">
                            {t('needsPartner')}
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
                                {t('speaksForLine', {
                                  partners: partners
                                    .filter((p) => member.partnerIds.includes(p.id))
                                    .map((p) => p.name)
                                    .join(', '),
                                })}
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
                            {t('change')}
                          </summary>
                          <ActionForm action={saveMember} className="mt-3 w-72">
                            <input type="hidden" name="membershipId" value={member.id} />
                            <div className="space-y-3.5">
                              <Field
                                label={t('roleLabel')}
                                hint={t('changeRoleHint')}
                              >
                                <select
                                  name="role"
                                  defaultValue={member.role ?? 'station_member'}
                                  className={inputClass}
                                >
                                  {allowed.map((role) => (
                                    <option key={role} value={role}>
                                      {tRole(role)}
                                    </option>
                                  ))}
                                </select>
                              </Field>

                              <fieldset>
                                <legend className="label-cap">{t('stationsLegend')}</legend>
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
                                  <legend className="label-cap">{t('speaksForLegend')}</legend>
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

                              <Submit busy={t('saving')}>{t('save')}</Submit>
                            </div>
                          </ActionForm>
                        </details>

                        <ActionForm action={dropMember}>
                          <input type="hidden" name="membershipId" value={member.id} />
                          <Submit
                            tone="danger"
                            busy={t('removing')}
                            confirm={t('removeConfirm')}
                          >
                            {t('remove')}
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

      <Panel title={t('joiningTitle')}>
        <p className="max-w-prose text-theme-sm text-gray-700 dark:text-gray-300">
          {t('joiningFirst')}
        </p>
        <p className="mt-3 max-w-prose text-theme-sm text-gray-700 dark:text-gray-300">
          {t('joiningSecond')}
        </p>
        {manages && organised && (
          <div className="mt-4 border-t border-gray-200 pt-4 dark:border-gray-800">
            <p className="max-w-prose text-theme-xs text-gray-500 dark:text-gray-400">
              {t('resyncNote')}
            </p>
            <ActionForm action={syncPeople} className="mt-3">
              <Submit tone="quiet" busy={t('resyncing')}>
                {t('resync')}
              </Submit>
            </ActionForm>
          </div>
        )}
      </Panel>
    </div>
  );
}
