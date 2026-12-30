/**
 * Whether each word of a search begins a word of the text, in any order, without case nor accents (ADR 0047):
 * `sante ep` finds "Épargne santé", and `new york` finds `America/New_York`.
 *
 * A plus sign before a digit is a part of its word: `utc-5` would otherwise find `UTC+5` as well.
 */
export function matchesSearch(text: string, search: string): boolean {
  const words = wordsOf(text);
  const searched = wordsOf(search);
  // Signs alone find nothing: they would show everything, as an empty search does.
  if (searched.length === 0) {
    return search.trim() === '';
  }
  return searched.every((beginning) => words.some((word) => word.startsWith(beginning)));
}

/** The accents come apart from their letters in the NFD form, but `œ` and `æ` remain one letter. */
function wordsOf(text: string): string[] {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replaceAll('œ', 'oe')
    .replaceAll('æ', 'ae')
    .split(/(?:(?!\+\d)[^\p{L}\p{N}])+/u)
    .filter((word) => word !== '');
}
