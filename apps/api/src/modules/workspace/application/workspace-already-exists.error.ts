import { ConflictError } from '../../platform/application/conflict.error.js';

/** A user owns one workspace at most, for now (ADR 0035). */
export class WorkspaceAlreadyExistsError extends ConflictError<'WORKSPACE_ALREADY_EXISTS'> {
  constructor() {
    super('WORKSPACE_ALREADY_EXISTS', 'This user already owns a workspace.');
  }
}
