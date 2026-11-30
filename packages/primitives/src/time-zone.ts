/**
 * Whether `value` is a time zone name known to the runtime (IANA database, e.g. "Europe/Paris"),
 * as required for `Workspace.timezone` (ADR 0005). Matching is case-insensitive, as in `Intl`.
 *
 * Fixed UTC offsets such as "+01:00" are rejected although `Intl` accepts them: they ignore
 * daylight saving time, so a workspace set to one would compute "today" one hour off all summer.
 */
export function isTimeZone(value: unknown): value is string {
  if (typeof value !== 'string' || value === '' || value.startsWith('+') || value.startsWith('-')) {
    return false;
  }
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}
