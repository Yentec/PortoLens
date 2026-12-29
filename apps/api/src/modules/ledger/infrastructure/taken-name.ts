import { z } from 'zod';

import { violatedIndexOf } from '../../platform/application/describe-error.js';

/** The result of the query that looks for a `NameHolder`: the index of K1 allows one at most. */
export const nameHolderRows = z.array(z.object({ id: z.uuid(), isArchived: z.boolean() })).max(1);

/**
 * Turns the violation of `nameIndex`, by a simultaneous request, into a `TakenError`. The transaction is
 * aborted: nothing can be read any more, not even whose name it is.
 */
export async function refuseTakenName(
  write: Promise<unknown>,
  nameIndex: string,
  TakenError: new () => Error,
): Promise<void> {
  try {
    await write;
  } catch (error) {
    throw violatedIndexOf(error) === nameIndex ? new TakenError() : error;
  }
}
