/**
 * One password can be typed as different characters: "é" is one code point on Windows, and may be an
 * "e" followed by an accent on macOS. Both must open the same account, so a password is
 * normalised (NFKC, as NIST SP 800-63B asks) before it is hashed or looked up (ADR 0032).
 */
export function normalizePassword(password: string): string {
  return password.normalize('NFKC');
}
