import { calendarDateSchema, idSchema } from '@portolens/contracts';

/** The filters of the list, as they are in the address of the page. Without a value, a filter hides nothing. */
export interface OperationFilters {
  readonly accountId?: string | undefined;
  readonly categoryId?: string | undefined;
  /** The first and the last day, both included. */
  readonly from?: string | undefined;
  readonly to?: string | undefined;
  /** The voided operations are among the others. */
  readonly voided?: true | undefined;
}

/**
 * Reads the filters of an address, where anything may be written: what the API would refuse is left out, one filter
 * at a time. The searched text is never there: it would stay in the history of the browser (ADR 0048).
 */
export function readFilters(search: Record<string, unknown>): OperationFilters {
  const from = calendarDateSchema.safeParse(search['from']).data;
  const to = calendarDateSchema.safeParse(search['to']).data;
  return {
    accountId: idSchema.safeParse(search['accountId']).data,
    categoryId: idSchema.safeParse(search['categoryId']).data,
    from,
    to: from !== undefined && to !== undefined && to < from ? undefined : to,
    voided: search['voided'] === true ? true : undefined,
  };
}

/** How many filters are in use. The two days are one period. */
export function countFilters(filters: OperationFilters): number {
  const { accountId, categoryId, from, to, voided } = filters;
  return [accountId, categoryId, from ?? to, voided].filter((filter) => filter !== undefined)
    .length;
}
