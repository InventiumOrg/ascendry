'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';

import { Panel } from '@/components/common/Panel';
import { useTenant } from '@/context/TenantContext';

/**
 * The operator's own storefront address, ready to hand out.
 *
 * A shop is reachable at `/s/<slug>` and **nowhere else**: there is no
 * directory of businesses, and the landing page offers a renter sign-up,
 * pricing and sign-in — never a way to search for a shop. So the link is the
 * whole of a business's public presence, and until now the console never said
 * what it was. An operator had to know their own slug, or guess it from the
 * name they typed at `/start`.
 *
 * Nothing is generated: the slug was written when the business was founded, on
 * a unique index, so this panel reads a value that already exists rather than
 * minting one. Showing it is the feature.
 *
 * The host comes from the browser rather than an environment variable, because
 * the link has to be the one the reader is actually on — a preview deployment,
 * a custom domain, or `localhost:8080` — and a variable set once in Vercel is
 * wrong for two of those three. That means the absolute URL is only known after
 * mount, so the path is shown first and the host fills in. The path alone is
 * still true and still copyable, which is why it is the pre-mount state rather
 * than a spinner.
 */
export default function ShopLink() {
  const tenant = useTenant();
  const t = useTranslations('admin.shopLink');
  const [origin, setOrigin] = useState('');
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  // A cleared flag, so the button says "Copied" for a moment and then goes back
  // to being a button. A permanent "Copied" stops the reader copying again.
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  // The principal named a tenant, so an empty slug means the row went missing
  // between the layout's two queries. Render nothing rather than a broken link.
  if (!tenant?.slug) return null;

  const path = `/s/${tenant.slug}`;
  const url = origin ? `${origin}${path}` : path;

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setFailed(false);
      setCopied(true);
    } catch {
      // Clipboard access needs a secure context and a permission the reader can
      // refuse. Saying so beats a button that silently does nothing.
      setFailed(true);
    }
  }

  return (
    <Panel title={t('title')} note={t('note')}>
      <div className="flex flex-wrap items-center gap-3">
        <code
          className="min-w-0 flex-1 truncate rounded-sm bg-gray-50 px-3 py-2.5 font-mono text-theme-sm text-gray-900 dark:bg-white/5 dark:text-gray-100"
          title={url}
        >
          {url}
        </code>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={copy}
            aria-live="polite"
            className="flex h-10 items-center rounded-sm bg-brand-900 px-4 text-theme-sm font-semibold text-white transition-colors hover:bg-brand-800 dark:bg-brand-500 dark:hover:bg-brand-600"
          >
            {copied ? t('copied') : t('copy')}
          </button>
          <a
            href={path}
            target="_blank"
            rel="noreferrer"
            className="flex h-10 items-center rounded-sm border border-gray-200 px-4 text-theme-sm font-semibold text-gray-700 transition-colors hover:text-gray-900 dark:border-gray-800 dark:text-gray-300 dark:hover:text-white"
          >
            {t('open')}
          </a>
        </div>
      </div>
      {failed && (
        <p className="mt-3 text-theme-sm text-gray-500 dark:text-gray-400">{t('copyFailed')}</p>
      )}
    </Panel>
  );
}
