import { Injectable } from '@nestjs/common';
import type { Language } from '@portolens/contracts';

import { DefaultCategories } from '../../ledger/application/default-categories.js';
import { AuditLog } from '../../platform/application/audit-log.js';
import { IdGenerator } from '../../platform/application/id-generator.js';
import { RequestContext } from '../../platform/application/request-context.js';
import { UnitOfWork } from '../../platform/application/unit-of-work.js';
import { MembershipRepository } from './membership.repository.js';
import { type Workspace, WorkspaceRepository } from './workspace.repository.js';
import { WorkspaceAlreadyExistsError } from './workspace-already-exists.error.js';

export interface NewWorkspace {
  readonly name: string;
  readonly timezone: string;
  /** The one of the default categories. The workspace itself has none. */
  readonly language: Language;
}

/**
 * Creates the workspace of the user who sent the request, with its default categories (ADR 0035).
 *
 * The only use case that chooses its workspace and opens its own unit of work: no guard can check a
 * workspace that does not exist yet, so the request had none when the interceptors ran.
 */
@Injectable()
export class CreateWorkspace {
  constructor(
    private readonly unitOfWork: UnitOfWork,
    private readonly requestContext: RequestContext,
    private readonly ids: IdGenerator,
    private readonly workspaces: WorkspaceRepository,
    private readonly memberships: MembershipRepository,
    private readonly defaultCategories: DefaultCategories,
    private readonly audit: AuditLog,
  ) {}

  /** @throws WorkspaceAlreadyExistsError when the user owns one already: nothing is saved. */
  async execute({ name, timezone, language }: NewWorkspace): Promise<Workspace> {
    const workspace: Workspace = { id: this.ids.next(), name, baseCurrency: 'EUR', timezone };
    this.requestContext.actsIn(workspace.id);

    return this.unitOfWork.run(async () => {
      await this.workspaces.create(workspace);
      if (!(await this.memberships.addMeAsOwner())) {
        throw new WorkspaceAlreadyExistsError();
      }
      await this.audit.record({
        action: 'workspace.created',
        entityId: workspace.id,
        after: workspace,
      });
      await this.defaultCategories.create(language);
      return workspace;
    });
  }
}
