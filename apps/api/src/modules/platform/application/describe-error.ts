/** What the logs may contain about an error. */
export interface ErrorDescription {
  /** Class and technical codes, e.g. `PrismaClientKnownRequestError (P2010, 23505)`. */
  readonly summary: string;
  /** Where it was thrown: the stack without its message. Undefined when there is none. */
  readonly frames: string | undefined;
}

/** Machine codes only (`P2010`, `ECONNREFUSED`, SQLSTATE `23505`): never free text. */
const TECHNICAL_CODE = /^[A-Z0-9_]{1,50}$/;

/** A V8 stack frame: it ends with a position, or with the marker of built-in code. */
const STACK_FRAME = /^\s+at .*(?::\d+:\d+\)?|\(<anonymous>\)|\(native\))$/;

/**
 * Describes an unexpected error for the logs **without its message** (ADR 0013, ADR 0019).
 *
 * Libraries copy the rejected value into their messages: Prisma prints the whole `data` of an
 * invalid query, PostgreSQL the malformed value, JSON.parse the text around the error, decimal.js
 * the amount. `error.stack` starts with that message, so it must not be logged as is either.
 */
export function describeError(error: unknown): ErrorDescription {
  if (!(error instanceof Error)) {
    return { summary: `a thrown value of type ${typeof error}`, frames: undefined };
  }
  const codes = [property(error, 'code'), sqlStateOf(error)].filter(isTechnicalCode);
  return {
    summary: codes.length > 0 ? `${className(error)} (${codes.join(', ')})` : className(error),
    frames: framesOf(error),
  };
}

function className(error: Error): string {
  // Not `error.name`: it is a writable property, sometimes set to free text.
  return error.constructor.name;
}

/**
 * The SQLSTATE of the PostgreSQL error behind a Prisma error, e.g. `23505`; undefined if none.
 *
 * Prisma wraps the PostgreSQL error in a `DriverAdapterError`: in its `meta` for a failed query
 * (its own code, P2010, says nothing about the cause), as is for a failed `COMMIT`.
 */
export function sqlStateOf(error: unknown): string | undefined {
  const code = property(databaseCauseOf(error), 'originalCode');
  return isTechnicalCode(code) ? code : undefined;
}

/**
 * The name of the unique index that a write violated, e.g. `category_workspace_name_lower_key`;
 * undefined for any other error. For a repository that turns the ones users can run into into a
 * `ConflictError` (ADR 0011).
 */
export function violatedIndexOf(error: unknown): string | undefined {
  const index = property(property(databaseCauseOf(error), 'constraint'), 'index');
  return typeof index === 'string' ? index : undefined;
}

function databaseCauseOf(error: unknown): unknown {
  const adapterError = property(property(error, 'meta'), 'driverAdapterError') ?? error;
  return property(adapterError, 'cause');
}

function framesOf(error: Error): string | undefined {
  const { message, stack = '' } = error;
  // Skip the message first: one of its own lines could look like a frame.
  const messageStart = stack.indexOf(message);
  const afterMessage = messageStart < 0 ? stack : stack.slice(messageStart + message.length);
  const frames = afterMessage.split('\n').filter((line) => STACK_FRAME.test(line));
  return frames.length > 0 ? frames.join('\n') : undefined;
}

function property(value: unknown, key: string): unknown {
  return typeof value === 'object' && value !== null
    ? (value as Record<string, unknown>)[key]
    : undefined;
}

function isTechnicalCode(code: unknown): code is string {
  return typeof code === 'string' && TECHNICAL_CODE.test(code);
}
