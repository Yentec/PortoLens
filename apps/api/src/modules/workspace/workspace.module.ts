import { Module } from '@nestjs/common';

import { IdentityModule } from '../identity/identity.module.js';
import { PlatformModule } from '../platform/platform.module.js';
import { GetMe } from './application/get-me.js';
import { MembershipRepository } from './application/membership.repository.js';
import { WorkspaceAccess } from './application/workspace-access.js';
import { MeController } from './http/me.controller.js';
import { WorkspaceMemberGuard } from './http/workspace-member.guard.js';
import { PrismaMembershipRepository } from './infrastructure/prisma-membership.repository.js';

/** The tenant and its members (ADR 0009, ADR 0011, ADR 0034). */
@Module({
  imports: [PlatformModule, IdentityModule],
  controllers: [MeController],
  providers: [
    GetMe,
    WorkspaceAccess,
    // Applied to every route by configureApp.
    WorkspaceMemberGuard,
    { provide: MembershipRepository, useClass: PrismaMembershipRepository },
  ],
})
export class WorkspaceModule {}
