import type { ErrorCode, ProblemDetails, ValidationError } from '@portolens/contracts';

/**
 * The three ways a call to the API can fail (ADR 0027). A cancelled call is not a failure: it
 * rejects with the reason of its signal, which TanStack Query ignores.
 *
 * None of them copies the body received, nor an error that quotes it: it may hold amounts and
 * labels, and errors end up in the console.
 */

/** The API refused the request, or failed, and said why (ADR 0019). */
export class ApiError extends Error {
  override readonly name = 'ApiError';

  readonly status: number;
  /** Translated as `errors.<CODE>` with `params`: see `errorMessage`. */
  readonly code: ErrorCode;
  readonly params: ProblemDetails['params'];
  /** To quote when reporting the error: it leads to the logs (ADR 0020). */
  readonly requestId: string;
  /** What is wrong in the request, with `VALIDATION_FAILED` only (ADR 0022). */
  readonly errors: readonly ValidationError[];

  constructor(problem: ProblemDetails) {
    super(`The API answered ${problem.status} ${problem.code} (request ${problem.requestId})`);
    this.status = problem.status;
    this.code = problem.code;
    this.params = problem.params;
    this.requestId = problem.requestId;
    this.errors = problem.errors ?? [];
  }
}

/**
 * No answer from the API: the network failed, or a proxy answered in its place because the API is
 * down. The request may have reached the API all the same.
 */
export class ApiUnreachableError extends Error {
  override readonly name = 'ApiUnreachableError';

  constructor() {
    super('The API cannot be reached');
  }
}

/** The answer does not match its contract: most likely, the page is older than the API. */
export class UnexpectedResponseError extends Error {
  override readonly name = 'UnexpectedResponseError';

  readonly status: number;

  constructor(status: number) {
    super(`The answer (HTTP ${status}) does not match its contract`);
    this.status = status;
  }
}
