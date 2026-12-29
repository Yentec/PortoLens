import { Module } from '@nestjs/common';

import { PlatformModule } from '../platform/platform.module.js';
import { CategoryRepository } from './application/category.repository.js';
import { CreateCategory } from './application/create-category.js';
import { DefaultCategories } from './application/default-categories.js';
import { CategoriesController } from './http/categories.controller.js';
import { PrismaCategoryRepository } from './infrastructure/prisma-category.repository.js';

/**
 * Accounts, categories, operations and checkpoints: the only module that writes them (ADR 0011).
 * The workspace module calls it, never the other way round (ADR 0035).
 */
@Module({
  imports: [PlatformModule],
  controllers: [CategoriesController],
  providers: [
    CreateCategory,
    DefaultCategories,
    { provide: CategoryRepository, useClass: PrismaCategoryRepository },
  ],
  exports: [DefaultCategories],
})
export class LedgerModule {}
