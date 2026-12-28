import { z } from 'zod';

/** An answer without a body (202, 204): the status says everything. */
export const emptyResponseSchema = z.undefined();
