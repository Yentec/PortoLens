import { describe, expect, it } from 'vitest';

import { matchesSearch } from './matches-search';

describe('matchesSearch (ADR 0047)', () => {
  it.each([
    ['Épargne santé', 'epa'],
    ['Épargne santé', 'SANTÉ'],
    ['Épargne santé', 'sante ep'],
    ['Épargne santé', ' e\u0301pargne '],
    ['Epargne', 'é'],
    ['Sœurs et famille', 'soeur'],
    ['Soeurs', 'sœ'],
    ['Curriculum vitæ', 'vitae'],
    ['Vacances d’été', "d'ete"],
    ['Vacances d’été', 'ete'],
    ['America/New_York', 'new york'],
    ['Courses', ''],
    ['Courses', '  '],
  ])('finds "%s" with "%s"', (text, search) => {
    expect(matchesSearch(text, search)).toBe(true);
  });

  it.each([
    ['Épargne', 'pargne'],
    ['Courses', 's'],
    ['Épargne santé', 'sante courses'],
    ['Courses', 'coursess'],
    ['Courses', '%'],
  ])('does not find "%s" with "%s"', (text, search) => {
    expect(matchesSearch(text, search)).toBe(false);
  });
});
