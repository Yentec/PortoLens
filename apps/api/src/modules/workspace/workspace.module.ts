import { Module } from '@nestjs/common';

import { IdentityModule } from '../identity/identity.module.js';
import { LedgerModule } from '../ledger/ledger.module.js';
import { PlatformModule } from '../platform/platform.module.js';
import { CreateWorkspace } from './application/create-workspace.js';
import { GetMe } from './application/get-me.js';
import { MembershipRepository } from './application/membership.repository.js';
import { WorkspaceRepository } from './application/workspace.repository.js';
import { WorkspaceAccess } from './application/workspace-access.js';
import { MeController } from './http/me.controller.js';
import { WorkspaceMemberGuard } from './http/workspace-member.guard.js';
import { WorkspacesController } from './http/workspaces.controller.js';
import { PrismaMembershipRepository } from './infrastructure/prisma-membership.repository.js';
import { PrismaWorkspaceRepository } from './infrastructure/prisma-workspace.repository.js';

/** The tenant and its members (ADR 0009, ADR 0011, ADR 0034, ADR 0035). */
@Module({
  imports: [PlatformModule, IdentityModule, LedgerModule],
  controllers: [MeController, WorkspacesController],
  providers: [
    CreateWorkspace,
    GetMe,
    WorkspaceAccess,
    // Applied to every route by configureApp.
    WorkspaceMemberGuard,
    { provide: MembershipRepository, useClass: PrismaMembershipRepository },
    { provide: WorkspaceRepository, useClass: PrismaWorkspaceRepository },
  ],
})
export class WorkspaceModule {}
