/**
 * Pages of the web application opened by the links of the emails (ADR 0031).
 *
 * A token is in the fragment, `/verify-email#token=…`: a browser never sends it to a server, so
 * it reaches neither the access logs nor the `Referer` header. The page reads it and sends it to
 * the API.
 */
export const EMAIL_LINK_PATHS = {
  /** Without a token. */
  signIn: '/sign-in',
  verifyEmail: '/verify-email',
  resetPassword: '/reset-password',
} as const;
