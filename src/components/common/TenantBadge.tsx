'use client';

import { useTranslations } from 'next-intl';

import { useTenant } from '@/context/TenantContext';

/**
 * Whose data is on screen, and what this person is in it.
 *
 * Every figure in the app is now scoped to one tenant, and nothing on screen
 * said which. That is fine with one business and dangerous with two: the
 * screens look identical, so a person with access to a second account has no
 * way to tell they are reading the wrong one. The name is the answer to
 * "whose stock is this?", which is why it sits in the header rather than on a
 * settings page.
 *
 * The role is shown beside it because it explains an absence. A station
 * member seeing three of their twelve items is correctly scoped, not broken,
 * and the only thing that distinguishes those two readings is knowing which
 * role is looking.
 */
export default function TenantBadge() {
  const tenant = useTenant();
  const t = useTranslations('admin.roles.label');
  if (!tenant) return null;

  return (
    // `min-w-0` with `truncate` below it is what makes a long business name
    // shorten instead of pushing the toggles off the end of the header.
    <div className="flex min-w-0 flex-1 flex-col justify-center lg:flex-none lg:border-l lg:border-gray-200 lg:pl-3 lg:dark:border-gray-800">
      <span
        className="truncate text-sm font-semibold leading-tight text-gray-900 dark:text-white"
        title={tenant.name}
      >
        {tenant.name}
      </span>
      {/* The role is dropped on a narrow screen, where the name has to win. */}
      <span className="hidden truncate text-xs leading-tight text-gray-500 dark:text-gray-400 lg:block">
        {t(tenant.role)}
      </span>
    </div>
  );
}
