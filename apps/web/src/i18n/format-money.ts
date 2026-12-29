import type { AccountResponse, Language } from '@portolens/contracts';

/** An amount as it is written in this language. It stays text: a number would round the largest ones. */
export function formatMoney(
  { amount, currency }: AccountResponse['balance'],
  language: Language,
): string {
  return new Intl.NumberFormat(language, { style: 'currency', currency }).format(
    amount as Intl.StringNumericLiteral,
  );
}
