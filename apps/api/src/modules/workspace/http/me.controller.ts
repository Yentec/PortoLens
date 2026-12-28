import { Controller, Get } from '@nestjs/common';
import type { MeResponse } from '@portolens/contracts';

import { GetMe } from '../application/get-me.js';

@Controller('v1/me')
export class MeController {
  constructor(private readonly getMe: GetMe) {}

  /** What the web application asks first: is someone signed in, and which workspace to open. */
  @Get()
  async read(): Promise<MeResponse> {
    const { user, memberships } = await this.getMe.execute();
    return {
      user: { id: user.id, email: user.email },
      workspaces: memberships.map(({ workspaceId, role }) => ({ id: workspaceId, role })),
    };
  }
}
