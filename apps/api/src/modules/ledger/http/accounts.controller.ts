import { Body, Controller, Get, Post } from '@nestjs/common';
import {
  type AccountResponse,
  type AccountsResponse,
  createAccountRequestSchema,
} from '@portolens/contracts';
import { CalendarDate, Money } from '@portolens/primitives';

import { createZodDto } from '../../platform/http/zod-dto.js';
import type { AccountWithBalance } from '../application/account.repository.js';
import { CreateAccount } from '../application/create-account.js';
import { ReadAccounts } from '../application/read-accounts.js';

class CreateAccountBody extends createZodDto(createAccountRequestSchema) {}

/** The accounts of a workspace, with their opening and their balance today (ADR 0041). */
@Controller('v1/workspaces/:workspaceId/accounts')
export class AccountsController {
  constructor(
    private readonly accounts: ReadAccounts,
    private readonly createAccount: CreateAccount,
  ) {}

  @Get()
  async list(): Promise<AccountsResponse> {
    return { items: (await this.accounts.list()).map(toResponse) };
  }

  @Post()
  async create(@Body() { name, kind, opening }: CreateAccountBody): Promise<AccountResponse> {
    const { id } = await this.createAccount.execute({
      name,
      kind,
      opening: {
        date: CalendarDate.parse(opening.date),
        // The only currency for now (M4).
        balance: Money.of(opening.balance, 'EUR'),
      },
    });
    return toResponse(await this.accounts.read(id));
  }
}

function toResponse({
  id,
  name,
  kind,
  opening,
  balance,
  archivedAt,
  version,
}: AccountWithBalance): AccountResponse {
  return {
    id,
    name,
    kind,
    opening: { date: opening.date.toJSON(), balance: opening.balance.toJSON() },
    balance: balance.toJSON(),
    archivedAt: archivedAt?.toISOString() ?? null,
    version,
  };
}
