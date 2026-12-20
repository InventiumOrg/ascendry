import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';

import { createBusiness } from '@/app/actions/register';
import { ActionForm, Field, Submit, inputClass } from '@/components/common/ActionForm';
import { Panel } from '@/components/common/Panel';
import { currentPrincipal, currentUserId } from '@/lib/data-server';

export const metadata: Metadata = {
  title: 'Start a rental business · Ascendry',
  robots: { index: false, follow: false },
};

export const dynamic = 'force-dynamic';

/**
 * Where a rental business is founded.
 *
 * It exists because signing up and starting a business used to be the same act:
 * the operator console created a tenant for whoever reached it, so every renter
 * who made an account became the owner-admin of a business called "My business"
 * (issue #2). Now a business has a name somebody typed and a moment somebody
 * chose.
 *
 * Signed-in only — it is the account that becomes the owner, so there has to be
 * one. An operator who already has a business is sent to it rather than offered
 * a second.
 */
export default async function StartPage() {
  const userId = await currentUserId();
  if (!userId) redirect('/sign-in');

  const existing = await currentPrincipal();
  if (existing) redirect('/dashboard');

  return (
    <div className="min-h-screen bg-gray-50 px-4 py-10 dark:bg-gray-950 sm:py-16">
      <div className="mx-auto max-w-lg">
        <header className="mb-5">
          <h1 className="text-title-sm font-semibold text-gray-900 dark:text-gray-100">
            Start a rental business
          </h1>
          <p className="mt-1.5 text-sm leading-relaxed text-gray-600 dark:text-gray-400">
            This creates the business you will run on Ascendry — your stations,
            your fleet, your staff and your rentals. You own it as its first
            admin.
          </p>
        </header>

        <Panel note="You can rename it later. The storefront address does not change once a customer has it.">
          <ActionForm action={createBusiness}>
            <Field
              label="Business name"
              hint="What your customers call you, e.g. Saigon Scooters."
            >
              <input
                type="text"
                name="name"
                required
                minLength={2}
                maxLength={80}
                autoFocus
                autoComplete="organization"
                placeholder="Saigon Scooters"
                className={inputClass}
              />
            </Field>
            <div className="mt-4">
              <Submit busy="Creating…">Create the business</Submit>
            </div>
          </ActionForm>
        </Panel>

        <p className="mt-5 text-theme-sm text-gray-600 dark:text-gray-400">
          Only renting a scooter?{' '}
          <Link
            href="/account/rentals"
            className="font-medium text-brand-600 hover:underline dark:text-brand-300"
          >
            Your rentals are here
          </Link>
          {' '}— you do not need a business for that.
        </p>
      </div>
    </div>
  );
}
