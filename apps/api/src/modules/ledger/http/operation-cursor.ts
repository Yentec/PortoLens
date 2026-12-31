import { calendarDateSchema, idSchema } from '@portolens/contracts';
import { CalendarDate } from '@portolens/primitives';
import { z } from 'zod';

import type { OperationPosition } from '../application/operation-page.js';

const contentSchema = z.tuple([calendarDateSchema, z.boolean(), idSchema]);

/**
 * The place where a page ends, in a form that the client only sends back (ADR 0046). It is not signed: a
 * forged one asks for another place of the same list.
 */
export function toCursor({ date, isOpening, id }: OperationPosition): string {
  return Buffer.from(JSON.stringify([date, isOpening, id])).toString('base64url');
}

/** Undefined when the API cannot have written it. */
export function fromCursor(cursor: string): OperationPosition | undefined {
  let content: unknown;
  try {
    content = JSON.parse(Buffer.from(cursor, 'base64url').toString());
  } catch {
    return undefined;
  }
  const { data } = contentSchema.safeParse(content);
  if (data === undefined) {
    return undefined;
  }
  const [date, isOpening, id] = data;
  return { date: CalendarDate.parse(date), isOpening, id };
}
