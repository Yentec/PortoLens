import { describe, expect, it } from 'vitest';

import styles from './styles.css?raw';

/** The colours of a theme: their name, then the light and the dark value. */
function coloursOf(selector: string): Map<string, readonly [string, string]> {
  const block = styles.split(`\n${selector} {\n`)[1]?.split('\n}')[0] ?? expect.fail(selector);
  return new Map(
    [...block.matchAll(/--([a-z-]+): (?:light-dark\((#\w{6}), (#\w{6})\)|(#\w{6}));/g)].map(
      ([, name = '', light = '', dark = '', both]) => [name, [both ?? light, both ?? dark]],
    ),
  );
}

const THEMES = {
  Yentec: coloursOf(':root'),
  neutral: coloursOf(":root[data-theme='neutral']"),
};

/** WCAG 2.2: 4.5 for a text, 3 for the border of a field and for the focus. */
const CONTRASTS = [
  ['foreground', 'background', 4.5],
  ['foreground', 'card', 4.5],
  ['muted-foreground', 'background', 4.5],
  ['muted-foreground', 'card', 4.5],
  ['muted-foreground', 'muted', 4.5],
  ['link', 'background', 4.5],
  ['link', 'card', 4.5],
  ['destructive', 'background', 4.5],
  ['destructive', 'card', 4.5],
  ['income', 'card', 4.5],
  ['income', 'muted', 4.5],
  ['expense', 'card', 4.5],
  ['expense', 'muted', 4.5],
  ['primary-foreground', 'primary', 4.5],
  ['secondary-foreground', 'secondary', 4.5],
  ['input', 'background', 3],
  ['input', 'card', 3],
  ['ring', 'background', 3],
  ['ring', 'card', 3],
  ['ring', 'muted', 3],
  ['sidebar-current-foreground', 'sidebar-current', 4.5],
] as const;

/** In the menu, which takes the dark colours in the Yentec theme. */
const SIDEBAR_CONTRASTS = [
  ['foreground', 'sidebar', 4.5],
  ['muted-foreground', 'sidebar', 4.5],
  ['link', 'sidebar', 4.5],
  ['destructive', 'sidebar', 4.5],
  ['primary', 'sidebar', 3],
  ['input', 'sidebar', 3],
  ['ring', 'sidebar', 3],
] as const;

describe('colours (ADR 0044)', () => {
  it('has the same colours in every theme', () => {
    const [first, ...others] = Object.values(THEMES).map((colours) => [...colours.keys()]);

    expect(first).toContain('primary');
    for (const names of others) {
      expect(names).toEqual(first);
    }
  });

  it.each(
    Object.entries(THEMES).flatMap(([theme, colours]) =>
      (['light', 'dark'] as const).map((mode, index) => ({ theme, mode, index, colours })),
    ),
  )('can be read in the $theme theme, $mode', ({ theme, colours, index }) => {
    const tooPale = (
      contrasts: readonly (readonly [string, string, number])[],
      version: number,
    ) => {
      const valueOf = (name: string) => colours.get(name)?.[version] ?? expect.fail(name);
      return contrasts.filter(
        ([front, back, minimum]) => contrast(valueOf(front), valueOf(back)) < minimum,
      );
    };

    expect(tooPale(CONTRASTS, index)).toEqual([]);
    expect(tooPale(SIDEBAR_CONTRASTS, theme === 'Yentec' ? 1 : index)).toEqual([]);
  });
});

function contrast(one: string, other: string): number {
  const [darker = 0, lighter = 0] = [luminance(one), luminance(other)].sort((a, b) => a - b);
  return (lighter + 0.05) / (darker + 0.05);
}

/** Relative luminance, as WCAG defines it. */
function luminance(colour: string): number {
  const [red = 0, green = 0, blue = 0] = [1, 3, 5]
    .map((start) => Number.parseInt(colour.slice(start, start + 2), 16) / 255)
    .map((part) => (part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4));
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}
