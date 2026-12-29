import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { NativeSelect } from '../ui/native-select';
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
  const [chosen, setChosen] = useState<(typeof APPEARANCE)[AppearanceName][number]>(() =>
    chosenAppearance(name),
  );

  return (
    <label className="flex items-center justify-between gap-2 text-sm">
      {t(`appearance.${name}`)}
      <span className="w-32">
        <NativeSelect
          value={chosen}
          onChange={(event) => {
            chooseAppearance(name, event.target.value);
            setChosen(chosenAppearance(name));
          }}
        >
          {APPEARANCE[name].map((option) => (
            <option key={option} value={option}>
              {t(`appearance.options.${option}`)}
            </option>
          ))}
        </NativeSelect>
      </span>
    </label>
  );
}
