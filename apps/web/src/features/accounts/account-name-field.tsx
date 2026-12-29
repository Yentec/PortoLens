import { NAME_LENGTH } from '@portolens/contracts';
import { useTranslation } from 'react-i18next';

import { TextField } from '../../forms/text-field';

export function AccountNameField({ defaultValue }: { readonly defaultValue?: string }) {
  const { t } = useTranslation();

  return (
    <TextField
      name="name"
      autoComplete="off"
      defaultValue={defaultValue}
      label={t('accounts.nameLabel')}
      expected={t('accounts.nameExpected', NAME_LENGTH)}
    />
  );
}
