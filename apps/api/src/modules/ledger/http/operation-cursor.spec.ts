import { CalendarDate } from '@portolens/primitives';
import { describe, expect, it } from 'vitest';

import { fromCursor, toCursor } from './operation-cursor.js';

const ID = '0193c4f2-7a1e-7c3d-9f00-2b8e5a6d4c10';

const encode = (text: string) => Buffer.from(text).toString('base64url');

describe('cursor of the operations (ADR 0046)', () => {
  it.each([true, false])(
    'gives back the place that it was made from (opening: %s)',
    (isOpening) => {
      const position = { date: CalendarDate.parse('2026-10-03'), isOpening, id: ID };

      const cursor = toCursor(position);

      expect(cursor).toMatch(/^[\w-]+$/);
      expect(fromCursor(cursor)).toEqual(position);
    },
  );

  it.each([
    ['nothing', ''],
    ['a text that is not JSON', 'abc'],
    ['another JSON value', encode('{"id":1}')],
    ['a day that does not exist', encode(`["2026-02-30",false,"${ID}"]`)],
    ['an identifier that is not one', encode('["2026-10-03",false,"1"]')],
    ['a part too many', encode(`["2026-10-03",false,"${ID}",1]`)],
  ])('refuses %s', (_, cursor) => {
    expect(fromCursor(cursor)).toBeUndefined();
  });
});
