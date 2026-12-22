/** Values interpolated by the web app in the translated message. Never personal data. */
export type DomainErrorParams = Readonly<Record<string, string | number>>;

/**
 * A business rule rejected the request. Every domain layer throws subclasses of this one, which
 * lives here because a domain may only import this package (ADR 0011).
 *
 * The API answers 422 with `code` and `params` (ADR 0019); the web app translates
 * `errors.<CODE>`. A code must therefore be listed in ERROR_CODES (@portolens/contracts): the API
 * treats an unlisted one as a bug and answers 500.
 *
 * The message is for developers and logs only. It never includes the rejected value: amounts and
 * labels are personal data and must not reach the logs.
 */
export abstract class DomainError<Code extends string = string> extends Error {
  readonly code: Code;
  readonly params: DomainErrorParams;

  constructor(code: Code, message: string, params: DomainErrorParams = {}) {
    super(message);
    this.name = 'DomainError';
    this.code = code;
    this.params = params;
  }
}
