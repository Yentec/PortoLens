import { CalendarDate } from '@portolens/primitives';
import { getRouteApi } from '@tanstack/react-router';
import { useState } from 'react';

const route = getRouteApi('/signed-in/workspaces/$workspaceId');

/**
 * Today in the time zone of the workspace (ADR 0005), as `YYYY-MM-DD`: near midnight, the device may be on
 * another day. The day when the component appeared: a form does not change under its user.
 */
export function useToday(): string {
  const timeZone = route.useRouteContext({ select: ({ workspace }) => workspace.timezone });
  const [today] = useState(() => CalendarDate.fromInstant(new Date(), timeZone).toString());
  return today;
}
