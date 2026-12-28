import { z } from 'zod';

import { languageSchema } from './language.js';

/** The longest address that SMTP can carry (RFC 5321). */
const EMAIL_MAX_LENGTH = 254;

/** Length of the password of an account, in characters, and its only rule of form (ADR 0013). */
export const PASSWORD_LENGTH = { min: 12, max: 128 } as const;

const emailSchema = z.email().max(EMAIL_MAX_LENGTH);

/** Chosen by the user: it must follow the rule. */
const newPasswordSchema = z.string().min(PASSWORD_LENGTH.min).max(PASSWORD_LENGTH.max);

/** To compare with the one of an account: too short, it is only a wrong one. */
const passwordSchema = z.string().min(1).max(PASSWORD_LENGTH.max);

/** Longer than any token the API sends: the one of a verification holds the address. */
const EMAILED_TOKEN_MAX_LENGTH = 2_000;

const emailedTokenSchema = z.string().min(1).max(EMAILED_TOKEN_MAX_LENGTH);

/**
 * `POST /api/v1/auth/sign-up` (ADR 0033): 202, whether the address already has an account or not. The
 * language is the one of the email that follows.
 */
export const signUpRequestSchema = z.strictObject({
  email: emailSchema,
  password: newPasswordSchema,
  language: languageSchema,
});

export type SignUpRequest = z.infer<typeof signUpRequestSchema>;

/**
 * `POST /api/v1/auth/verify-email` (ADR 0033): 204 and a session cookie. The token comes from the
 * link of the email. The password proves that whoever opens the link created the account.
 */
export const verifyEmailRequestSchema = z.strictObject({
  token: emailedTokenSchema,
  password: passwordSchema,
});

export type VerifyEmailRequest = z.infer<typeof verifyEmailRequestSchema>;

/**
 * `POST /api/v1/auth/forgot-password` (ADR 0033): 202, whether the address has an account or not.
 */
export const forgotPasswordRequestSchema = z.strictObject({
  email: emailSchema,
  language: languageSchema,
});

export type ForgotPasswordRequest = z.infer<typeof forgotPasswordRequestSchema>;

/**
 * `POST /api/v1/auth/reset-password` (ADR 0033): 204, without a session. The token comes from the link
 * of the email. The language is the one of the email that tells the change.
 */
export const resetPasswordRequestSchema = z.strictObject({
  token: emailedTokenSchema,
  password: newPasswordSchema,
  language: languageSchema,
});

export type ResetPasswordRequest = z.infer<typeof resetPasswordRequestSchema>;

/**
 * `POST /api/v1/auth/sign-in` (ADR 0033): 204 and a session cookie.
 *
 * The language is the one of the email sent when the address is still to be confirmed.
 */
export const signInRequestSchema = z.strictObject({
  email: emailSchema,
  password: passwordSchema,
  language: languageSchema,
});

export type SignInRequest = z.infer<typeof signInRequestSchema>;
