import { DomainError } from '@portolens/primitives';

/** O7: a voided operation stays in the history as it was (ADR 0045). */
export class OperationVoidedError extends DomainError<'OPERATION_VOIDED'> {
  constructor() {
    super('OPERATION_VOIDED', 'A voided operation can no longer change.');
  }
}
