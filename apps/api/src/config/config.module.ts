import { type DynamicModule, Module } from '@nestjs/common';

import { AppConfig } from './app-config.js';

/**
 * Makes the configuration validated by main.ts injectable as `AppConfig`.
 *
 * The configuration is passed in rather than read here: only main.ts reads the process
 * environment (ESLint rule), so a configuration error stops the API before NestJS starts, and
 * tests build their own configuration without depending on the machine's environment.
 * Global because every module may need settings; it provides nothing else.
 */
@Module({})
export class ConfigModule {
  static register(config: AppConfig): DynamicModule {
    return {
      module: ConfigModule,
      global: true,
      providers: [{ provide: AppConfig, useValue: config }],
      exports: [AppConfig],
    };
  }
}
