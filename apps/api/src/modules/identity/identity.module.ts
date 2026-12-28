import { Module } from '@nestjs/common';

import { PlatformModule } from '../platform/platform.module.js';
import { AccountEmails } from './application/account-emails.js';
import { BreachedPasswords } from './application/breached-passwords.js';
import { BetterAuth } from './infrastructure/better-auth.js';
import { PwnedPasswords } from './infrastructure/pwned-passwords.js';

/** Who signs in: accounts, passwords and sessions, on top of Better Auth (ADR 0029, ADR 0032). */
@Module({
  imports: [PlatformModule],
  providers: [AccountEmails, BetterAuth, { provide: BreachedPasswords, useClass: PwnedPasswords }],
})
export class IdentityModule {}
