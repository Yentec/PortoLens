import { ERROR_CODES } from '@portolens/contracts';
import i18next from 'i18next';
import { describe, expect, it } from 'vitest';

import en from './locales/en.json';
import fr from './locales/fr.json';

type Messages = { readonly [key: string]: string | Messages };

/** Flattens nested messages into "section.key" → text. */
function flatten(messages: Messages, prefix = ''): Map<string, string> {
  const entries = new Map<string, string>();
  for (const [key, value] of Object.entries(messages)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'string') {
      entries.set(path, value);
    } else {
      for (const [nestedPath, text] of flatten(value, path)) {
        entries.set(nestedPath, text);
      }
    }
  }
  return entries;
}

/** Interpolation variables of a message: "at most {{scale}} places" → ["scale"]. */
function placeholders(text: string): string[] {
  return [...text.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((match) => match[1] ?? '').sort();
}

const english = flatten(en);
const french = flatten(fr);

describe('locales', () => {
  // Only English is type-checked (i18next.d.ts): this keeps French in step with it.
  it('defines the same keys in French and English', () => {
    expect([...french.keys()].sort()).toEqual([...english.keys()].sort());
  });

  it('translates every error code the API may return, in both languages', () => {
    for (const code of ERROR_CODES) {
      expect(english.has(`errors.${code}`), `en: errors.${code}`).toBe(true);
      expect(french.has(`errors.${code}`), `fr: errors.${code}`).toBe(true);
    }
  });

  it('has no empty message', () => {
    for (const [path, text] of [...english, ...french]) {
      expect(text.trim(), path).not.toBe('');
    }
  });

  it('uses the same interpolation variables in both languages', () => {
    for (const [path, text] of english) {
      expect(placeholders(french.get(path) ?? ''), path).toEqual(placeholders(text));
    }
  });

  it('renders an error code with the params sent by the API', async () => {
    const i18n = i18next.createInstance();
    await i18n.init({
      resources: { en: { translation: en }, fr: { translation: fr } },
      lng: 'fr',
      interpolation: { escapeValue: false },
    });

    expect(i18n.t('errors.MONEY_SCALE_EXCEEDED', { scale: 2 })).toBe(
      'Le montant ne peut pas avoir plus de 2 décimales.',
    );
  });
});
