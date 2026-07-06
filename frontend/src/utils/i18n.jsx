import React, { createContext, useContext, useState, useEffect } from 'react';

// Import all JSON translations statically (standard in Vite/ESM configurations to guarantee offline loading)
import en from '../i18n/en.json';
import hi from '../i18n/hi.json';
import ta from '../i18n/ta.json';
import te from '../i18n/te.json';
import kn from '../i18n/kn.json';
import ml from '../i18n/ml.json';
import mr from '../i18n/mr.json';
import bn from '../i18n/bn.json';
import gu from '../i18n/gu.json';
import pa from '../i18n/pa.json';
import or from '../i18n/or.json';
import ur from '../i18n/ur.json';

const translations = { en, hi, ta, te, kn, ml, mr, bn, gu, pa, or, ur };

const I18nContext = createContext(null);

export const languages = [
  { code: 'en', name: 'English' },
  { code: 'hi', name: 'हिन्दी (Hindi)' },
  { code: 'ta', name: 'தமிழ் (Tamil)' },
  { code: 'te', name: 'తెలుగు (Telugu)' },
  { code: 'kn', name: 'ಕನ್ನಡ (Kannada)' },
  { code: 'ml', name: 'മലയാളം (Malayalam)' },
  { code: 'mr', name: 'मराठी (Marathi)' },
  { code: 'bn', name: 'বাংলা (Bengali)' },
  { code: 'gu', name: 'ગુજરાતી (Gujarati)' },
  { code: 'pa', name: 'ਪੰਜਾਬੀ (Punjabi)' },
  { code: 'or', name: 'ଓଡ଼ିଆ (Odia)' },
  { code: 'ur', name: 'اردو (Urdu)' }
];

export function I18nProvider({ children }) {
  const [locale, setLocale] = useState(() => {
    const saved = localStorage.getItem('sahyta_locale');
    if (saved && translations[saved]) return saved;
    
    // Auto-detect browser/device language
    const navLang = navigator.language?.split('-')[0];
    if (navLang && translations[navLang]) return navLang;
    
    return 'en';
  });

  useEffect(() => {
    localStorage.setItem('sahyta_locale', locale);
    // Apply lang attribute to HTML tag
    document.documentElement.lang = locale;
  }, [locale]);

  const t = (key) => {
    const dict = translations[locale] || translations.en;
    if (dict[key] !== undefined) return dict[key];
    
    // Fallback to English if key is missing in the chosen language
    const fallbackDict = translations.en;
    return fallbackDict[key] !== undefined ? fallbackDict[key] : key;
  };

  return (
    <I18nContext.Provider value={{ locale, setLocale, t, languages }}>
      {children}
    </I18nContext.Provider>
  );
}

export function useTranslation() {
  const context = useContext(I18nContext);
  if (!context) {
    throw new Error('useTranslation must be used within an I18nProvider');
  }
  return context;
}
