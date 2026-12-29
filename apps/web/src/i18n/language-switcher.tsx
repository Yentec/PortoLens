import { type Language, LANGUAGES } from '@portolens/contracts';
import { useTranslation } from 'react-i18next';

import { NativeSelect } from '../ui/native-select';
import { rememberLanguage } from './init-i18n';

export function LanguageSwitcher() {
  const { t, i18n } = useTranslation();

  async function change(language: Language): Promise<void> {
    await i18n.changeLanguage(language);
    rememberLanguage(language);
    document.documentElement.lang = language;
  }

  return (
    <label className="flex items-center justify-between gap-2 text-sm">
      {t('language.label')}
      <span className="w-32">
        <NativeSelect
          value={i18n.resolvedLanguage}
          onChange={(event) => void change(event.target.value as Language)}
        >
          {LANGUAGES.map((language) => (
            <option key={language} value={language}>
              {t(`language.${language}`)}
            </option>
          ))}
        </NativeSelect>
      </span>
    </label>
  );
}
