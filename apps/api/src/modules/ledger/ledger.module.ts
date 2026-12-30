import { Module } from '@nestjs/common';

import { PlatformModule } from '../platform/platform.module.js';
import { AccountRepository } from './application/account.repository.js';
import { ArchiveAccount } from './application/archive-account.js';
import { ArchiveCategory } from './application/archive-category.js';
import { CategoryRepository } from './application/category.repository.js';
import { ChangeCategory } from './application/change-category.js';
import { ChangeOpening } from './application/change-opening.js';
import { ChangeTransaction } from './application/change-transaction.js';
import { CreateAccount } from './application/create-account.js';
import { CreateCategory } from './application/create-category.js';
import { CreateTransaction } from './application/create-transaction.js';
import { DefaultCategories } from './application/default-categories.js';
import { OperationRepository } from './application/operation.repository.js';
import { ReadAccounts } from './application/read-accounts.js';
import { RenameAccount } from './application/rename-account.js';
import { VoidOperation } from './application/void-operation.js';
import { WorkspaceCalendar } from './application/workspace-calendar.js';
import { AccountsController } from './http/accounts.controller.js';
import { CategoriesController } from './http/categories.controller.js';
import { OperationsController } from './http/operations.controller.js';
import { TransactionsController } from './http/transactions.controller.js';
import { PrismaAccountRepository } from './infrastructure/prisma-account.repository.js';
import { PrismaCategoryRepository } from './infrastructure/prisma-category.repository.js';
import { PrismaOperationRepository } from './infrastructure/prisma-operation.repository.js';
import { PrismaWorkspaceCalendar } from './infrastructure/prisma-workspace-calendar.js';

/**
 * Accounts, categories, operations and checkpoints: the only module that writes them (ADR 0011).
 * The workspace module calls it, never the other way round (ADR 0035).
 */
@Module({
  imports: [PlatformModule],
  controllers: [
    AccountsController,
    CategoriesController,
    OperationsController,
    TransactionsController,
  ],
  providers: [
    ArchiveAccount,
    ArchiveCategory,
    ChangeCategory,
    ChangeOpening,
    ChangeTransaction,
    CreateAccount,
    CreateCategory,
    CreateTransaction,
    DefaultCategories,
    ReadAccounts,
    RenameAccount,
    VoidOperation,
    { provide: AccountRepository, useClass: PrismaAccountRepository },
    { provide: CategoryRepository, useClass: PrismaCategoryRepository },
    { provide: OperationRepository, useClass: PrismaOperationRepository },
    { provide: WorkspaceCalendar, useClass: PrismaWorkspaceCalendar },
  ],
  exports: [DefaultCategories],
})
export class LedgerModule {}
