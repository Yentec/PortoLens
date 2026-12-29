/** Three ways to write the thousands. A separator alone in front of three digits is refused: see below. */
const AMOUNTS = [
  /^(\d+|\d{1,3}(?:\s\d{3})+)(?:[.,](\d{1,2}))?$/,
  /^(\d{1,3}(?:,\d{3})+)\.(\d{1,2})$/,
  /^(\d{1,3}(?:\.\d{3})+),(\d{1,2})$/,
];

/**
 * The amount that someone typed, or pasted from the screen or from their bank, as the API expects it (ADR
 * 0043): `1 234,56 €` and `1,234.56` are `1234.56`. Text only: a number would round the largest ones.
 *
 * `undefined` when it cannot be read for sure: `1,234` is one euro and something in French, and more than a
 * thousand in English.
 */
export function readAmount(text: string): string | undefined {
  // The minus sign of a text processor is not the one of the keyboard. `\s` includes the spaces of `Intl`.
  const [, sign, digits] = /^([-\u2212]?)\s*€?\s*(\d[\d\s.,]*?)\s*€?$/.exec(text.trim()) ?? [];
  if (digits === undefined) {
    return undefined;
  }
  for (const pattern of AMOUNTS) {
    const [, whole, cents] = pattern.exec(digits) ?? [];
    if (whole !== undefined) {
      return `${sign ? '-' : ''}${whole.replace(/\D/g, '')}${cents === undefined ? '' : `.${cents}`}`;
    }
  }
  return undefined;
}
