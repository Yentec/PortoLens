import { z } from 'zod';

/** Length of the name of a category or an account, in characters, without the spaces around it. */
export const NAME_LENGTH = { min: 1, max: 100 } as const;

/**
 * The name that a user gives to a category or an account (ADR 0040), without the spaces around it. It
 * is unique in the workspace (K1), so its accents are written in one way: `é` is also `e` followed by an
 * accent, which looks the same and which the database takes for another name.
 */
export const nameSchema = z
  .string()
  .trim()
  .normalize('NFC')
  .min(NAME_LENGTH.min)
  .max(NAME_LENGTH.max);
