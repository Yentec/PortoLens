import { Body, Controller, Get, HttpCode, Param, Post, Put } from '@nestjs/common';
import {
  type AccountResponse,
  type AccountsResponse,
  createAccountRequestSchema,
  idSchema,
  type OpeningRequest,
  openingRequestSchema,
  renameAccountRequestSchema,
} from '@portolens/contracts';
import { CalendarDate, Money } from '@portolens/primitives';
import { z } from 'zod';

import { IfMatch } from '../../platform/http/if-match.js';
import { createZodDto } from '../../platform/http/zod-dto.js';
import type { AccountWithBalance } from '../application/account.repository.js';
import { ArchiveAccount } from '../application/archive-account.js';
import { ChangeOpening } from '../application/change-opening.js';
import { CreateAccount } from '../application/create-account.js';
import { ReadAccounts } from '../application/read-accounts.js';
import { RenameAccount } from '../application/rename-account.js';
import type { Opening } from '../domain/account.js';

class CreateAccountBody extends createZodDto(createAccountRequestSchema) {}

class RenameAccountBody extends createZodDto(renameAccountRequestSchema) {}

class OpeningBody extends createZodDto(openingRequestSchema) {}

class AccountParams extends createZodDto(
  z.strictObject({ workspaceId: idSchema, accountId: idSchema }),
) {}

/** The accounts of a workspace, with their opening and their balance today (ADR 0041). */
@Controller('v1/workspaces/:workspaceId/accounts')
export class AccountsController {
  constructor(
    private readonly accounts: ReadAccounts,
    private readonly createAccount: CreateAccount,
    private readonly renameAccount: RenameAccount,
    private readonly changeOpening: ChangeOpening,
    private readonly archiveAccount: ArchiveAccount,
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
      opening: toOpening(opening),
    });
    return this.answer(id);
  }

  @Put(':accountId')
  async rename(
    @Param() { accountId: id }: AccountParams,
    @Body() { name }: RenameAccountBody,
    @IfMatch() version: number,
  ): Promise<AccountResponse> {
    await this.renameAccount.execute({ id, name, version });
    return this.answer(id);
  }

  @Put(':accountId/opening')
  async correctOpening(
    @Param() { accountId: id }: AccountParams,
    @Body() body: OpeningBody,
    @IfMatch() version: number,
  ): Promise<AccountResponse> {
    await this.changeOpening.execute({ id, opening: toOpening(body), version });
    return this.answer(id);
  }

  @Post(':accountId/archive')
  @HttpCode(200)
  async archive(
    @Param() { accountId: id }: AccountParams,
    @IfMatch() version: number,
  ): Promise<AccountResponse> {
    await this.archiveAccount.archive({ id, version });
    return this.answer(id);
  }

  @Post(':accountId/unarchive')
  @HttpCode(200)
  async unarchive(
    @Param() { accountId: id }: AccountParams,
    @IfMatch() version: number,
  ): Promise<AccountResponse> {
    await this.archiveAccount.unarchive({ id, version });
    return this.answer(id);
  }

  /** The use cases know no balance: the account is read again with it, in the same transaction. */
  private async answer(id: string): Promise<AccountResponse> {
    return toResponse(await this.accounts.read(id));
  }
}

function toOpening({ date, balance }: OpeningRequest): Opening {
  // The only currency for now (M4).
  return { date: CalendarDate.parse(date), balance: Money.of(balance, 'EUR') };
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
