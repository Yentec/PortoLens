import { Body, Controller, Get, HttpCode, Param, Post, Put } from '@nestjs/common';
import {
  type CategoriesResponse,
  categoryRequestSchema,
  type CategoryResponse,
  idSchema,
} from '@portolens/contracts';
import { z } from 'zod';

import { IfMatch } from '../../platform/http/if-match.js';
import { createZodDto } from '../../platform/http/zod-dto.js';
import { ArchiveCategory } from '../application/archive-category.js';
import { CategoryRepository } from '../application/category.repository.js';
import { ChangeCategory } from '../application/change-category.js';
import { CreateCategory } from '../application/create-category.js';
import type { Category } from '../domain/category.js';

class CategoryBody extends createZodDto(categoryRequestSchema) {}

class CategoryParams extends createZodDto(
  z.strictObject({ workspaceId: idSchema, categoryId: idSchema }),
) {}

/** The categories of a workspace (ADR 0040). */
@Controller('v1/workspaces/:workspaceId/categories')
export class CategoriesController {
  constructor(
    private readonly categories: CategoryRepository,
    private readonly createCategory: CreateCategory,
    private readonly changeCategory: ChangeCategory,
    private readonly archiveCategory: ArchiveCategory,
  ) {}

  @Get()
  async list(): Promise<CategoriesResponse> {
    return { items: (await this.categories.findAll()).map(toResponse) };
  }

  @Post()
  async create(@Body() body: CategoryBody): Promise<CategoryResponse> {
    return toResponse(await this.createCategory.execute(body));
  }

  @Put(':categoryId')
  async change(
    @Param() { categoryId: id }: CategoryParams,
    @Body() { name, kind }: CategoryBody,
    @IfMatch() version: number,
  ): Promise<CategoryResponse> {
    return toResponse(await this.changeCategory.execute({ id, name, kind, version }));
  }

  @Post(':categoryId/archive')
  @HttpCode(200)
  async archive(
    @Param() { categoryId: id }: CategoryParams,
    @IfMatch() version: number,
  ): Promise<CategoryResponse> {
    return toResponse(await this.archiveCategory.archive({ id, version }));
  }

  @Post(':categoryId/unarchive')
  @HttpCode(200)
  async unarchive(
    @Param() { categoryId: id }: CategoryParams,
    @IfMatch() version: number,
  ): Promise<CategoryResponse> {
    return toResponse(await this.archiveCategory.unarchive({ id, version }));
  }
}

function toResponse({ id, name, kind, archivedAt, version }: Category): CategoryResponse {
  return { id, name, kind, archivedAt: archivedAt?.toISOString() ?? null, version };
}
