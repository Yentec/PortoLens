import 'reflect-metadata';

import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';

import { AppModule } from './app.module.js';
import { APP_OPTIONS, configureApp } from './app.setup.js';
import { type AppConfig, InvalidConfigError, loadConfig } from './config/app-config.js';

async function bootstrap(): Promise<void> {
  // The only place that reads the process environment (ESLint rule): validated before NestJS
  // starts, so an invalid variable ends with a plain list instead of a dependency injection error.
  let config: AppConfig;
  try {
    config = loadConfig(process.env);
  } catch (error) {
    if (error instanceof InvalidConfigError) {
      Logger.error(error.message, 'Bootstrap');
      process.exitCode = 1;
      return;
    }
    throw error;
  }

  const app = configureApp(
    await NestFactory.create<NestExpressApplication>(AppModule.register(config), APP_OPTIONS),
  );
  await app.listen(config.port);

  Logger.log(`API listening on http://localhost:${config.port}/api`, 'Bootstrap');
}

await bootstrap();
