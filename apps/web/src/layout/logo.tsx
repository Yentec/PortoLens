import { useTranslation } from 'react-i18next';

/** The same ring as `public/favicon.svg`. */
export function Logo() {
  const { t } = useTranslation();

  return (
    <p className="flex items-center gap-2 text-lg font-semibold tracking-tight">
      <span aria-hidden className="size-5 rounded-full border-4 border-primary" />
      {t('app.title')}
    </p>
  );
}
