import { describe, expect, it } from 'vitest';

import { LANGUAGES, languageSchema } from './language.js';

describe('languageSchema', () => {
  it('accepts every language of the interface', () => {
    expect(LANGUAGES.map((language) => languageSchema.parse(language))).toEqual(['en', 'fr']);
  });

  it.each(['de', 'fr-FR', 'FR', ''])('refuses %j', (value) => {
    expect(languageSchema.safeParse(value).success).toBe(false);
  });
});
