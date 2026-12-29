import { problemDetailsSchema } from '@portolens/contracts';

import { ApiError, ApiUnreachableError, UnexpectedResponseError } from './api-errors';

/** A response schema of `@portolens/contracts`: all that is needed here is that it checks. */
export interface ResponseSchema<T> {
  /** Returns the checked value; throws when it does not have the expected shape. */
  parse(value: unknown): T;
}

/** Relative: the web app and the API share one origin (ADR 0013). */
export type ApiPath = `/api/${string}`;

interface ReadOptions {
  readonly method?: 'GET';
  /** Cancels the call: the one TanStack Query gives to a query function. */
  readonly signal?: AbortSignal;
}

interface PostOptions {
  readonly method: 'POST';
  readonly body: object;
  /**
   * One per intent of the user, the same for every attempt (ADR 0023). Components use
   * `useApiPost`, which takes care of it.
   */
  readonly idempotencyKey: string;
  /** For a command on an entity: the version that the user sees (ADR 0038). */
  readonly version?: number | undefined;
  readonly signal?: AbortSignal;
}

interface PutOptions {
  readonly method: 'PUT';
  readonly body: object;
  /** The version that the user sees: the API refuses the change when there is a newer one (ADR 0038). */
  readonly version: number;
  readonly signal?: AbortSignal;
}

type CallOptions = ReadOptions | PostOptions | PutOptions;

/**
 * Calls the API and checks its answer against the shared contract (ADR 0018, ADR 0027): what it
 * returns can be trusted, anything else is an error. Every call to the API goes through it.
 *
 * @throws ApiError when the API answers with an error.
 * @throws ApiUnreachableError when the API does not answer.
 * @throws UnexpectedResponseError when the answer does not match its contract.
 */
export async function apiFetch<T>(
  schema: ResponseSchema<T>,
  path: ApiPath,
  options: CallOptions = {},
): Promise<T> {
  const { response, body } = await send(path, toRequest(options));

  // fetch does not reject on an HTTP error.
  if (!response.ok) {
    const problem = problemDetailsSchema.safeParse(body);
    if (problem.success) {
      throw new ApiError(problem.data);
    }
    // The API always explains its errors: this 5xx comes from a proxy that could not reach it.
    throw response.status >= 500
      ? new ApiUnreachableError()
      : new UnexpectedResponseError(response.status);
  }

  try {
    return schema.parse(body);
  } catch {
    throw new UnexpectedResponseError(response.status);
  }
}

function toRequest(options: CallOptions): RequestInit {
  const signal = options.signal ?? null;
  if (options.method !== 'POST' && options.method !== 'PUT') {
    return { signal };
  }
  // The quotes belong to both headers: a Structured Field string (ADR 0023) and an entity tag.
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (options.method === 'POST') {
    headers['Idempotency-Key'] = `"${options.idempotencyKey}"`;
  }
  if (options.version !== undefined) {
    headers['If-Match'] = `"${String(options.version)}"`;
  }
  return { method: options.method, headers, body: JSON.stringify(options.body), signal };
}

/** Sends the request and reads the whole answer: the network may fail during both. */
async function send(
  path: string,
  init: RequestInit,
): Promise<{ response: Response; body: unknown }> {
  try {
    const response = await fetch(path, init);
    return { response, body: parseBody(await response.text()) };
  } catch (error) {
    if (init.signal?.aborted) {
      throw error;
    }
    throw new ApiUnreachableError();
  }
}

/** Accepted by no contract, unlike `undefined`, which `emptyResponseSchema` expects. */
const NOT_JSON = Symbol('not JSON');

function parseBody(text: string): unknown {
  if (text === '') {
    return undefined;
  }
  try {
    return JSON.parse(text);
  } catch {
    // The error quotes the text.
    return NOT_JSON;
  }
}
