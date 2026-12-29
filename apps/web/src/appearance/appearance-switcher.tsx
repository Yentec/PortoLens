import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Select } from '../ui/select';
import { APPEARANCE, type AppearanceName, chooseAppearance, chosenAppearance } from './appearance';

/** The theme, and its light or dark version. */
export function AppearanceSwitcher() {
  return (
    <>
      <AppearanceSelect name="theme" />
      <AppearanceSelect name="mode" />
    </>
  );
}

function AppearanceSelect({ name }: { readonly name: AppearanceName }) {
  const { t } = useTranslation();
  const id = useId();
  const [chosen, setChosen] = useState<(typeof APPEARANCE)[AppearanceName][number]>(() =>
    chosenAppearance(name),
  );

  return (
    <div className="flex items-center justify-between gap-2 text-sm">
      <label htmlFor={id}>{t(`appearance.${name}`)}</label>
      <span className="w-32">
        <Select
          id={id}
          options={APPEARANCE[name].map((option) => ({
            value: option,
            label: t(`appearance.options.${option}`),
          }))}
          value={chosen}
          onChange={(option) => {
            chooseAppearance(name, option);
            setChosen(chosenAppearance(name));
          }}
        />
      </span>
    </div>
  );
}
