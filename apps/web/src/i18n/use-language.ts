import { type Language, LANGUAGES } from '@portolens/contracts';
import { useTranslation } from 'react-i18next';

/** The language of the interface, for the requests that produce text: emails, default categories. */
export function useLanguage(): Language {
  const { i18n } = useTranslation();
  return LANGUAGES.find((language) => language === i18n.resolvedLanguage) ?? LANGUAGES[0];
}
