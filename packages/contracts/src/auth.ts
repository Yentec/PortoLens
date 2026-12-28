import { z } from 'zod';

import { languageSchema } from './language.js';

/** The longest address that SMTP can carry (RFC 5321). */
const EMAIL_MAX_LENGTH = 254;

/** Longer than any password an account can have (ADR 0013): the API never hashes more than this. */
const PASSWORD_MAX_LENGTH = 128;

const emailSchema = z.email().max(EMAIL_MAX_LENGTH);

/**
 * `POST /api/v1/auth/sign-in` (ADR 0033): 204 and a session cookie.
 *
 * A password too short for an account is accepted here, and refused like any wrong one. The
 * language is the one of the email sent when the address is still to be confirmed.
 */
export const signInRequestSchema = z.strictObject({
  email: emailSchema,
  password: z.string().min(1).max(PASSWORD_MAX_LENGTH),
  language: languageSchema,
});

export type SignInRequest = z.infer<typeof signInRequestSchema>;
