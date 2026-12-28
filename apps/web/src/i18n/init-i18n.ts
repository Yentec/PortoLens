import { type Language, LANGUAGES } from '@portolens/contracts';
import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';

import en from './locales/en.json';
import fr from './locales/fr.json';

/** A language without its messages does not compile. */
const RESOURCES: Record<Language, { translation: object }> = {
  en: { translation: en },
  fr: { translation: fr },
};

const DEFAULT_LANGUAGE: Language = 'en';
const STORAGE_KEY = 'portolens.language';

function isSupported(value: string): value is Language {
  return (LANGUAGES as readonly string[]).includes(value);
}

/**
 * Picks the stored choice, then the browser preferences, then English (ADR 0014).
 * Storage can be unavailable (private mode, blocked site data): it is optional.
 */
export function detectLanguage(): Language {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored && isSupported(stored)) {
      return stored;
    }
  } catch {
    // Ignore: fall back to browser preferences.
  }
  for (const tag of navigator.languages) {
    const base = tag.split('-')[0] ?? '';
    if (isSupported(base)) {
      return base;
    }
  }
  return DEFAULT_LANGUAGE;
}

export function rememberLanguage(language: Language): void {
  try {
    localStorage.setItem(STORAGE_KEY, language);
  } catch {
    // Ignore: the choice simply will not survive a reload.
  }
}

export async function initI18n(): Promise<void> {
  const language = detectLanguage();
  await i18next.use(initReactI18next).init({
    resources: RESOURCES,
    lng: language,
    fallbackLng: DEFAULT_LANGUAGE,
    supportedLngs: LANGUAGES,
    // React already escapes rendered values.
    interpolation: { escapeValue: false },
  });
  document.documentElement.lang = language;
}
