import React from 'react';
import { useTranslation } from '../utils/i18n';
import { Globe, Check } from 'lucide-react';

export default function LanguageSelector() {
  const { locale, setLocale, languages, t } = useTranslation();

  return (
    <div className="lang-panel">
      <div className="panel-row" style={{ gap: '8px', marginBottom: '6px' }}>
        <Globe size={18} style={{ color: 'var(--color-primary)', flexShrink: 0 }} />
        <h3 className="section-title" style={{ textTransform: 'none', letterSpacing: 'normal', fontSize: '0.9rem' }}>{t('language')}</h3>
      </div>

      <div className="lang-grid">
        {languages.map((lang) => {
          const isSelected = locale === lang.code;
          return (
            <button
              key={lang.code}
              onClick={() => setLocale(lang.code)}
              className={`lang-btn${isSelected ? ' active' : ''}`}
            >
              <span>{lang.name}</span>
              {isSelected && <Check size={14} style={{ marginLeft: '4px', flexShrink: 0 }} />}
            </button>
          );
        })}
      </div>
    </div>
  );
}
