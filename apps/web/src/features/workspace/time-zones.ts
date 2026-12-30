import { createWorkspaceRequestSchema } from '@portolens/contracts';

/** The default of ADR 0005, when the browser does not know where it is. */
const DEFAULT_TIME_ZONE = 'Europe/Paris';

/**
 * The time zones to choose from, and the one of the browser, to start with. It may be named
 * `Etc/Unknown`, which no workspace accepts (ADR 0035), or be missing from the list, like `UTC`.
 */
export function timeZones(): { readonly names: readonly string[]; readonly detected: string } {
  const { timeZone } = new Intl.DateTimeFormat().resolvedOptions();
  const isUsable = createWorkspaceRequestSchema.shape.timezone.safeParse(timeZone).success;
  const detected = isUsable ? timeZone : DEFAULT_TIME_ZONE;
  const names = new Set([...Intl.supportedValuesOf('timeZone'), detected]);
  return { names: [...names].sort(), detected };
}

/** What a clock of this time zone shows beside UTC at `instant`: `UTC+1` in Paris in winter, `UTC+2` in summer. */
export function utcOffset(timeZone: string, instant: Date): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    timeZoneName: 'shortOffset',
  }).formatToParts(instant);
  const name = parts.find(({ type }) => type === 'timeZoneName')?.value ?? '';
  // Some browsers write no number for zero.
  return name === 'GMT' ? 'UTC+0' : name.replace('GMT', 'UTC');
}
