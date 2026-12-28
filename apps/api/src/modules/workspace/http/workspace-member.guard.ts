import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { idSchema } from '@portolens/contracts';

import { NotFoundError } from '../../platform/application/not-found.error.js';
import { WorkspaceAccess } from '../application/workspace-access.js';

/** The path parameters, once Express has matched the route. */
interface RoutedRequest {
  readonly params: Readonly<Record<string, unknown>>;
}

/**
 * Requires the user to be a member of the workspace named by the path, on every route that has
 * `:workspaceId` (ADR 0034), and records it in `RequestContext`. Registered globally by
 * `configureApp`, after `AuthGuard`. A route that names its parameter otherwise acts in no
 * workspace: its queries fail.
 */
@Injectable()
export class WorkspaceMemberGuard implements CanActivate {
  constructor(private readonly access: WorkspaceAccess) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const { workspaceId } = context.switchToHttp().getRequest<RoutedRequest>().params;
    if (workspaceId === undefined) {
      return true;
    }
    // A guard runs before the validation pipe: this value is still anything a client typed.
    const id = idSchema.safeParse(workspaceId);
    if (!id.success) {
      throw new NotFoundError();
    }
    await this.access.enter(id.data);
    return true;
  }
}
