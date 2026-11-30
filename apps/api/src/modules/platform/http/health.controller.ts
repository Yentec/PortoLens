import { Controller, Get } from '@nestjs/common';
import type { HealthResponse } from '@portolens/contracts';

/**
 * Liveness probe used by the hosting platform and by local checks.
 * It does not touch the database: a readiness check will be added with Prisma (lot 2).
 * The response shape is the shared contract (`healthResponseSchema` in @portolens/contracts).
 */
@Controller('health')
export class HealthController {
  @Get()
  check(): HealthResponse {
    return { status: 'ok' };
  }
}
