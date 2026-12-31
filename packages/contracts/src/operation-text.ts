import { z } from 'zod';

/** In characters, without the spaces around the label. */
export const LABEL_LENGTH = { min: 1, max: 200 } as const;

/** Fifty lines with a note each must fit in the 100 kB that the API reads (ADR 0045). */
export const NOTE_MAX_LENGTH = 500;

/** What an operation is about, as its user writes it, without the spaces around it (ADR 0045). */
export const labelSchema = z
  .string()
  .trim()
  .normalize('NFC')
  .min(LABEL_LENGTH.min)
  .max(LABEL_LENGTH.max);

/** A free text on an operation or a line. An empty one is no note: null, as in the answers. */
export const noteSchema = z
  .string()
  .trim()
  .normalize('NFC')
  .max(NOTE_MAX_LENGTH)
  .transform((note) => (note === '' ? null : note))
  .nullable();
