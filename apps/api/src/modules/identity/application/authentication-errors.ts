import { DomainError } from '@portolens/primitives';

/** Unknown address or wrong password: never say which (ADR 0013). */
export class InvalidCredentialsError extends DomainError<'INVALID_CREDENTIALS'> {
  constructor() {
    super('INVALID_CREDENTIALS', 'No account has this address and this password.');
  }
}

/** The password appears in a public breach (ADR 0032): the user must choose another one. */
export class PasswordBreachedError extends DomainError<'PASSWORD_BREACHED'> {
  constructor() {
    super('PASSWORD_BREACHED', 'The password appears in a data breach.');
  }
}

/** Never say why: changed, expired, or for an account that no longer exists. */
export class VerificationTokenInvalidError extends DomainError<'VERIFICATION_TOKEN_INVALID'> {
  constructor() {
    super('VERIFICATION_TOKEN_INVALID', 'The verification link cannot be used.');
  }
}

/** Never say why: unknown, already used, expired, or for an account that no longer exists. */
export class ResetTokenInvalidError extends DomainError<'RESET_TOKEN_INVALID'> {
  constructor() {
    super('RESET_TOKEN_INVALID', 'The link to choose a new password cannot be used.');
  }
}

/** Only for someone who knows the password: anyone else gets `InvalidCredentialsError`. */
export class EmailNotVerifiedError extends DomainError<'EMAIL_NOT_VERIFIED'> {
  constructor() {
    super('EMAIL_NOT_VERIFIED', 'The address of this account is not confirmed yet.');
  }
}
