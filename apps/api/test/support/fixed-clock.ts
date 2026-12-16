import { Clock } from '../../src/modules/platform/application/clock.js';

/** Without its offset, `Date.parse` reads the local time of the machine: the test would vary. */
const ISO_INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/;

/** A clock stopped at one instant, for tests. `today()` stays the production code. */
export class FixedClock extends Clock {
  private readonly instant: number;

  /** @param instant an ISO 8601 instant with its offset, e.g. `2026-03-29T22:00:00Z`. */
  constructor(instant: string) {
    super();
    this.instant = Date.parse(instant);
    if (!ISO_INSTANT.test(instant) || Number.isNaN(this.instant)) {
      throw new RangeError(`Not an ISO 8601 instant: ${instant}`);
    }
  }

  now(): Date {
    return new Date(this.instant);
  }
}
