import type { CalendarDate } from '@portolens/primitives';

/**
 * Port: which day it is in the workspace of the request (ADR 0005). The ledger reads the time zone in the
 * database: it does not depend on the workspace module (ADR 0035). Queried inside a unit of work.
 * Never `import type` it: decorator metadata needs the runtime class.
 */
export abstract class WorkspaceCalendar {
  /** @throws NotFoundError when the workspace was deleted since the guard checked the membership. */
  abstract today(): Promise<CalendarDate>;
}
