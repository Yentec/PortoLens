import { z } from 'zod';

/**
 * Languages of the interface and of the emails, the default one first (ADR 0014, ADR 0031). A
 * request that produces an email or default categories says which one to use.
 */
export const LANGUAGES = ['en', 'fr'] as const;

export const languageSchema = z.enum(LANGUAGES);

export type Language = z.infer<typeof languageSchema>;
