import type { AccountResponse, Language } from '@portolens/contracts';

type Money = AccountResponse['balance'];

/** An amount as it is written in this language. It stays text: a number would round the largest ones. */
export function formatMoney({ amount, currency }: Money, language: Language): string {
  return new Intl.NumberFormat(language, { style: 'currency', currency }).format(
    amount as Intl.StringNumericLiteral,
  );
}

/** Money that goes out or comes in: with its sign in both cases. */
export function formatMovement({ amount, currency }: Money, language: Language): string {
  return new Intl.NumberFormat(language, {
    style: 'currency',
    currency,
    signDisplay: 'exceptZero',
  }).format(amount as Intl.StringNumericLiteral);
}

/** The same without what nobody types, to correct it in a field: `1234,50`. */
export function formatAmount({ amount }: Money, language: Language): string {
  return new Intl.NumberFormat(language, { minimumFractionDigits: 2, useGrouping: false }).format(
    amount as Intl.StringNumericLiteral,
  );
}
