import type { AccountResponse } from '@portolens/contracts';
import { useTranslation } from 'react-i18next';

import { AmountField } from '../../forms/amount-field';
import { TextField } from '../../forms/text-field';
import { formatAmount } from '../../i18n/format-money';
import { useLanguage } from '../../i18n/use-language';
import { useToday } from '../workspace/use-today';

interface OpeningFieldsProps {
  /** Where the opening is in the request: it is a part of a new account, and the whole of a correction. */
  readonly within?: 'opening.';
  /** The one to correct. */
  readonly opening?: AccountResponse['opening'];
}

/** The balance of an account on the day when its tracking starts (ADR 0004). */
export function OpeningFields({ within, opening }: OpeningFieldsProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  const today = useToday();
  const prefix = within ?? '';

  return (
    <>
      <TextField
        name={`${prefix}date`}
        type="date"
        max={today}
        defaultValue={opening?.date ?? today}
        label={t('accounts.openingDate')}
        expected={t('accounts.openingDateExpected')}
      />
      <AmountField
        name={`${prefix}balance`}
        defaultValue={opening && formatAmount(opening.balance, language)}
        isRule
        label={t('accounts.openingBalance')}
        expected={t('accounts.openingBalanceExpected')}
      />
    </>
  );
}
