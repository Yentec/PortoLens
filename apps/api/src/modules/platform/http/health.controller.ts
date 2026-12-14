import { Controller, Get } from '@nestjs/common';
import type { HealthResponse, ReadinessResponse } from '@portolens/contracts';

import { DatabaseReadiness } from '../infrastructure/database-readiness.js';

/**
 * Probes used by the hosting platform and by local checks. Two questions, two routes: a database
 * outage must stop the traffic (readiness), not restart the process (liveness).
 * The response shapes are shared contracts (@portolens/contracts).
 */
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
