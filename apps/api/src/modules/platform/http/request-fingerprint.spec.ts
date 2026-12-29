import { describe, expect, it } from 'vitest';

import { canonicalJson, fingerprintOf } from './request-fingerprint.js';

const REQUEST = {
  method: 'POST',
  url: '/api/v1/workspaces/a/operations/b/void',
  userId: 'user-a',
  body: { label: 'Groceries', lines: [{ amount: '-1.00' }, { amount: '-2.00' }] },
};

describe('canonicalJson', () => {
  it('sorts the keys at every level and keeps the order of arrays', () => {
    const value: unknown = JSON.parse(
      '{ "b": [ {"d": 1, "c": null}, [], {} ], "a": "x\\"y", "é": true }',
    );

    expect(canonicalJson(value)).toBe('{"a":"x\\"y","b":[{"c":null,"d":1},[],{}],"é":true}');
  });

  it('keeps a key named __proto__, which would vanish from a copied object', () => {
    const text = '{"__proto__":{"amount":"1"}}';

    expect(canonicalJson(JSON.parse(text))).toBe(text);
  });

  it('accepts a body nested deeper than the call stack, or with many items', () => {
    const deep = '['.repeat(50_000) + ']'.repeat(50_000);
    const wide = `[${Array.from({ length: 50_000 }, () => '1').join(',')}]`;

    expect(canonicalJson(JSON.parse(deep)) === deep).toBe(true);
    expect(canonicalJson(JSON.parse(wide)) === wide).toBe(true);
  });
});

describe('fingerprintOf', () => {
  it('is the same for the same data, whatever the order of its keys', () => {
    const { label, lines } = REQUEST.body;

    expect(fingerprintOf({ ...REQUEST, body: { lines, label } })).toBe(fingerprintOf(REQUEST));
    expect(fingerprintOf(REQUEST)).toMatch(/^[0-9a-f]{64}$/);
  });

  it.each([
    ['the method', { method: 'PUT' }],
    ['the resource', { url: '/api/v1/workspaces/a/operations/c/void' }],
    ['the user', { userId: 'user-b' }],
    ['the body', { body: { ...REQUEST.body, label: 'Rent' } }],
    [
      'the order of an array',
      { body: { ...REQUEST.body, lines: REQUEST.body.lines.toReversed() } },
    ],
    ['the presence of a body', { body: undefined }],
    ['the presence of a version', { ifMatch: '"1"' }],
  ])('changes with %s', (_label, change) => {
    expect(fingerprintOf({ ...REQUEST, ...change })).not.toBe(fingerprintOf(REQUEST));
  });

  it('changes with the version', () => {
    expect(fingerprintOf({ ...REQUEST, ifMatch: '"1"' })).not.toBe(
      fingerprintOf({ ...REQUEST, ifMatch: '"2"' }),
    );
  });

  it('stays the one of the keys already stored when there is no version', () => {
    expect(fingerprintOf({ ...REQUEST, body: {}, ifMatch: undefined })).toBe(
      '60fcdfc6121f25f95cd68ec293abb937e734c75187ca056a0cf5fc9f1293b60b',
    );
  });
});
