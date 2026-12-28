import { sqlStateOf } from '../application/describe-error.js';

/**
 * Codes of Prisma for a connection that is refused, lost or too slow to come: P1000 login refused,
 * P1001 unreachable, P1002 and P1008 too slow, P1003 no such database, P1010 access denied, P1011
 * TLS, P1017 closed, P2024 and P2037 none left.
 */
const PRISMA_CODES: ReadonlySet<unknown> = new Set([
  'P1000',
  'P1001',
  'P1002',
  'P1003',
  'P1008',
  'P1010',
  'P1011',
  'P1017',
  'P2024',
  'P2037',
]);

/** SQLSTATE classes: 08 connection, 53 no resources left, 57P server stopping or starting. */
const SQL_STATE = /^(?:08|53|57P)/;

/**
 * Errors without a code of their own. node-postgres gives none to its errors, and Prisma passes them
 * on as they are; the code of the last one, P2028, is also the one of transactions used wrongly.
 */
const MESSAGES: ReadonlySet<string> = new Set([
  'Connection terminated',
  'Connection terminated due to connection timeout',
  'Connection terminated unexpectedly',
  'Query read timeout',
  'timeout exceeded when trying to connect',
  'Transaction API error: Unable to start a transaction in the given time.',
]);

/** Better Auth wraps an error once; a chain of causes could loop. */
const MAX_DEPTH = 5;

/** Whether `error`, or one of its causes, comes from a database that does not answer. */
export function isDatabaseOutage(error: unknown): boolean {
  let current = error;
  for (let depth = 0; depth < MAX_DEPTH && current instanceof Error; depth += 1) {
    if (
      ('code' in current && PRISMA_CODES.has(current.code)) ||
      SQL_STATE.test(sqlStateOf(current) ?? '') ||
      MESSAGES.has(current.message)
    ) {
      return true;
    }
    current = current.cause;
  }
  return false;
}
