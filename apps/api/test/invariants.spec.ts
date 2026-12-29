import { globSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// The register of invariants, docs/invariants.md, against the whole repository (ADR 0037). Each test
// lists the offending identifiers and expects none, so a failure names them.

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));

const register = readFileSync(`${ROOT}docs/invariants.md`, 'utf8');
const [listed = '', reservedSection = ''] = register.split('\n## Reserved\n');
const families = firstColumn(listed, '[A-Z]');
const inForce = firstColumn(listed, '[A-Z][0-9]+');
const reserved = firstColumn(reservedSection, '[A-Z][0-9]+');

const files = globSync('{apps,packages}/**/*.{ts,tsx,sql,prisma}', {
  cwd: ROOT,
  exclude: ['**/node_modules', '**/dist', '**/generated'],
}).map((path) => ({
  path: path.replaceAll('\\', '/'),
  text: readFileSync(`${ROOT}${path}`, 'utf8'),
}));

/** Identifiers that start a string of a test file: the name of a test, or the rule it gives. */
const tested = files
  .filter(({ path }) => /\.spec\.tsx?$/.test(path))
  .flatMap(({ path, text }) => identifiers(path, text, /(?<=['"`])[A-Z][0-9]{1,2}(?=[: ])/g));

/** Identifiers of a known family, anywhere: names of tests, comments, SQL. */
const cited = files.flatMap(({ path, text }) =>
  identifiers(path, text, new RegExp(`\\b[${families.join('')}][0-9]{1,2}\\b`, 'g')),
);

describe('register of invariants', () => {
  it('is read with its families, its rules and the files that cite them', () => {
    expect(families).not.toEqual([]);
    expect(inForce).not.toEqual([]);
    expect(cited).not.toEqual([]);
    expect(tested).not.toEqual([]);
  });

  it('lists each identifier once, in a family that it describes', () => {
    const all = [...inForce, ...reserved];

    expect(all.filter((id, index) => all.indexOf(id) !== index)).toEqual([]);
    expect(all.filter((id) => !families.includes(id.charAt(0)))).toEqual([]);
  });

  it('defines every identifier that the code cites', () => {
    const known = new Set([...inForce, ...reserved]);

    const unknown = [...tested, ...cited].filter(({ id }) => !known.has(id));

    expect([...new Set(unknown.map(({ id, path }) => `${id} in ${path}`))]).toEqual([]);
  });

  it('has a test named after each rule in force (ADR 0015)', () => {
    const names = new Set(tested.map(({ id }) => id));

    expect(inForce.filter((id) => !names.has(id))).toEqual([]);
  });

  it('puts a rule in force as soon as it has a test', () => {
    const names = new Set(tested.map(({ id }) => id));

    expect(reserved.filter((id) => names.has(id))).toEqual([]);
  });
});

function firstColumn(markdown: string, pattern: string): string[] {
  return [...markdown.matchAll(new RegExp(`^\\| \`(${pattern})\` +\\|`, 'gm'))].map(
    ([, id = '']) => id,
  );
}

function identifiers(path: string, text: string, pattern: RegExp): { id: string; path: string }[] {
  return [...text.matchAll(pattern)].map(([id]) => ({ id, path }));
}
