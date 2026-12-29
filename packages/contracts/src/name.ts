import { z } from 'zod';

const MIN_LENGTH = 1;
const MAX_LENGTH = 100;

/**
 * The name that a user gives to a category or an account (ADR 0040), without the spaces around it. It
 * is unique in the workspace (K1), so its accents are written in one way: `é` is also `e` followed by an
 * accent, which looks the same and which the database takes for another name.
 */
export const nameSchema = z.string().trim().normalize('NFC').min(MIN_LENGTH).max(MAX_LENGTH);
