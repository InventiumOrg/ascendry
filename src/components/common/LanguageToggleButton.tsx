'use client';

import React from 'react';

import { useLocaleChoice } from '@/context/LocaleContext';
import { LOCALES, type Locale } from '@/lib/locale';

const LABEL: Record<Locale, string> = { en: 'EN', vi: 'VI' };

/**
 * Which language the reader is looking at. Mirrors `CurrencyToggleButton`
 * exactly — both options shown, not one flipping label, same reasoning: the
 * choice is between two readings of the same screen.
 */
export function LanguageToggleButton() {
  const { locale, setLocale } = useLocaleChoice();

  return (
    <div
      role="group"
      aria-label="Language shown"
      className="flex h-10 items-center rounded-sm border border-gray-200 bg-white p-0.5 dark:border-gray-800 dark:bg-transparent"
    >
      {LOCALES.map((option) => {
        const active = option === locale;
        return (
          <button
            key={option}
            type="button"
            onClick={() => setLocale(option)}
            aria-pressed={active}
            className={`flex h-full min-w-[2.5rem] items-center justify-center px-2 font-mono text-[11px] font-semibold tracking-wider transition-colors ${
              active
                ? 'bg-brand-900 text-white dark:bg-brand-500'
                : 'text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white'
            }`}
          >
            {LABEL[option]}
          </button>
        );
      })}
    </div>
  );
}

export default LanguageToggleButton;
