import { CalendarDate } from '@portolens/primitives';

/**
 * Port: the current time (ADR 0005, ADR 0011). Use cases read it here, never with `new Date()`,
 * so that tests can fix it.
 *
 * An abstract class rather than an interface: it doubles as the NestJS injection token.
 * Never `import type` it: decorator metadata needs the runtime class.
 */
export abstract class Clock {
  /** The current instant. A new object on every call: changing it changes nothing else. */
  abstract now(): Date;

  /**
   * The calendar date in `timeZone` now: "today" for a workspace is
   * `clock.today(workspace.timezone)`, never the UTC day (ADR 0005).
   *
   * @throws PrimitiveError TIME_ZONE_INVALID
   */
  today(timeZone: string): CalendarDate {
    return CalendarDate.fromInstant(this.now(), timeZone);
  }
}
