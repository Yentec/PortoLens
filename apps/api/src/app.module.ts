import { type DynamicModule, Module } from '@nestjs/common';

import type { AppConfig } from './config/app-config.js';
import { ConfigModule } from './config/config.module.js';
import { IdentityModule } from './modules/identity/identity.module.js';
import { LedgerModule } from './modules/ledger/ledger.module.js';
import { PlatformModule } from './modules/platform/platform.module.js';
import { WorkspaceModule } from './modules/workspace/workspace.module.js';

/**
 * Root module: only composes business modules (ADR 0011). It holds no logic of its own.
 * It receives the configuration validated by main.ts (or built by a test).
 */
@Module({})
export class AppModule {
  static register(config: AppConfig): DynamicModule {
    return {
      module: AppModule,
      imports: [
        ConfigModule.register(config),
        PlatformModule,
        IdentityModule,
        LedgerModule,
        WorkspaceModule,
      ],
    };
  }
}
