import { type Language, LANGUAGES } from '@portolens/contracts';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import { Select } from '../ui/select';
import { rememberLanguage } from './init-i18n';

export function LanguageSwitcher() {
  const { t, i18n } = useTranslation();
  const id = useId();

  async function change(language: Language): Promise<void> {
    await i18n.changeLanguage(language);
    rememberLanguage(language);
    document.documentElement.lang = language;
  }

  return (
    <div className="flex items-center justify-between gap-2 text-sm">
      <label htmlFor={id}>{t('language.label')}</label>
      <span className="w-32">
        <Select
          id={id}
          options={LANGUAGES.map((language) => ({
            value: language,
            label: t(`language.${language}`),
          }))}
          value={i18n.resolvedLanguage}
          onChange={(language) => void change(language as Language)}
        />
      </span>
    </div>
  );
}
