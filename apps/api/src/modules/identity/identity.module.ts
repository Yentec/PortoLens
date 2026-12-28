import { Module } from '@nestjs/common';

import { PlatformModule } from '../platform/platform.module.js';
import { AccountEmails } from './application/account-emails.js';
import { Authentication } from './application/authentication.js';
import { BreachedPasswords } from './application/breached-passwords.js';
import { CurrentUser } from './application/current-user.js';
import { EmailQuota } from './application/email-quota.js';
import { AuthController } from './http/auth.controller.js';
import { AuthGuard } from './http/auth.guard.js';
import { BetterAuth } from './infrastructure/better-auth.js';
import { BetterAuthAuthentication } from './infrastructure/better-auth-authentication.js';
import { PrismaCurrentUser } from './infrastructure/prisma-current-user.js';
import { PwnedPasswords } from './infrastructure/pwned-passwords.js';

/** Who signs in: accounts, passwords and sessions, on top of Better Auth (ADR 0029, ADR 0032, ADR 0033). */
@Module({
  imports: [PlatformModule],
  controllers: [AuthController],
  providers: [
    AccountEmails,
    // Applied to every route by configureApp.
    AuthGuard,
    BetterAuth,
    EmailQuota,
    { provide: Authentication, useClass: BetterAuthAuthentication },
    { provide: BreachedPasswords, useClass: PwnedPasswords },
    { provide: CurrentUser, useClass: PrismaCurrentUser },
  ],
  exports: [CurrentUser],
})
export class IdentityModule {}
