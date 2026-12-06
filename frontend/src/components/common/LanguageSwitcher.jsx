/**
 * src/components/common/LanguageSwitcher.jsx
 * ------------------------------------------
 * One compact switcher for English, Hindi and Punjabi, shared by every page.
 */

import React from 'react';
import { useLanguage } from '../../context/LanguageContext';

const OPTIONS = [
  { code: 'en', label: 'EN' },
  { code: 'hi', label: 'हिं' },
  { code: 'pa', label: 'ਪੰ' },
];

const LanguageSwitcher = ({ className = '' }) => {
  const { lang, setLang } = useLanguage();

  return (
    <div className={`inline-flex rounded-lg bg-raised p-0.5 ${className}`} role="group" aria-label="Language">
      {OPTIONS.map((opt) => {
        const active = lang === opt.code;
        return (
          <button
            key={opt.code}
            type="button"
            onClick={() => setLang(opt.code)}
            aria-pressed={active}
            className={`flex h-7 min-w-8 items-center justify-center rounded-md px-2 text-xs font-medium transition-colors cursor-pointer ${
              active
                ? 'bg-card text-ink shadow-[inset_0_0_0_1px_var(--color-hairline-strong)]'
                : 'text-muted hover:text-ink'
            }`}
          >
            <span lang={opt.code}>{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
};

export default LanguageSwitcher;
