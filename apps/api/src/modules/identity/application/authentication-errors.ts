import { DomainError } from '@portolens/primitives';

/** Unknown address or wrong password: never say which (ADR 0013). */
export class InvalidCredentialsError extends DomainError<'INVALID_CREDENTIALS'> {
  constructor() {
    super('INVALID_CREDENTIALS', 'No account has this address and this password.');
  }
}

/** Only for someone who knows the password: anyone else gets `InvalidCredentialsError`. */
export class EmailNotVerifiedError extends DomainError<'EMAIL_NOT_VERIFIED'> {
  constructor() {
    super('EMAIL_NOT_VERIFIED', 'The address of this account is not confirmed yet.');
  }
}
