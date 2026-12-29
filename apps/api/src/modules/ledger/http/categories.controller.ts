import { Body, Controller, Get, Post } from '@nestjs/common';
import {
  type CategoriesResponse,
  type CategoryResponse,
  createCategoryRequestSchema,
} from '@portolens/contracts';

import { createZodDto } from '../../platform/http/zod-dto.js';
import { CategoryRepository } from '../application/category.repository.js';
import { CreateCategory } from '../application/create-category.js';
import type { Category } from '../domain/category.js';

class CreateCategoryBody extends createZodDto(createCategoryRequestSchema) {}

/** The categories of a workspace (ADR 0040). */
@Controller('v1/workspaces/:workspaceId/categories')
export class CategoriesController {
  constructor(
    private readonly categories: CategoryRepository,
    private readonly createCategory: CreateCategory,
  ) {}

  @Get()
  async list(): Promise<CategoriesResponse> {
    return { items: (await this.categories.findAll()).map(toResponse) };
  }

  @Post()
  async create(@Body() body: CreateCategoryBody): Promise<CategoryResponse> {
    return toResponse(await this.createCategory.execute(body));
  }
}

function toResponse({ id, name, kind, archivedAt, version }: Category): CategoryResponse {
  return { id, name, kind, archivedAt: archivedAt?.toISOString() ?? null, version };
}
