import { ConflictError } from '../../platform/application/conflict.error.js';

/** K1: another account of the workspace has this name, whatever its case (ADR 0041). */
export class AccountNameTakenError extends ConflictError<'ACCOUNT_NAME_TAKEN'> {
  constructor() {
    super('ACCOUNT_NAME_TAKEN', 'Another account has this name.');
  }
}

/** The same, when it is an archived one: the user may not see it, and can restore it instead. */
export class ArchivedAccountNameTakenError extends ConflictError<'ARCHIVED_ACCOUNT_NAME_TAKEN'> {
  constructor() {
    super('ARCHIVED_ACCOUNT_NAME_TAKEN', 'An archived account has this name.');
  }
}
