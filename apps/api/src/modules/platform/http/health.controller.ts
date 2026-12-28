import { Controller, Get } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import type { HealthResponse, ReadinessResponse } from '@portolens/contracts';

import { DatabaseReadiness } from '../infrastructure/database-readiness.js';
import { Public } from './public.js';

/**
 * Probes used by the hosting platform and by local checks. Two questions, two routes: a database
 * outage must stop the traffic (readiness), not restart the process (liveness).
 * Neither is rate limited: the platform would take a 429 for an outage (ADR 0026).
 * The response shapes are shared contracts (@portolens/contracts).
 */
@Public()
@SkipThrottle()
@Controller('health')
export class HealthController {
  constructor(private readonly database: DatabaseReadiness) {}

  /** Liveness: the process answers. Never touches the database. */
  @Get()
  check(): HealthResponse {
    return { status: 'ok' };
  }

  /** Readiness: the database answers too. 503 SERVICE_UNAVAILABLE otherwise. */
  @Get('ready')
  async ready(): Promise<ReadinessResponse> {
    await this.database.check();
    return { status: 'ready' };
  }
}
