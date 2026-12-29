import type { HistoryState } from '@tanstack/react-router';

declare module '@tanstack/react-router' {
  interface HistoryState {
    /** The page to open once signed in. Only the application writes it: a link cannot (ADR 0043). */
    readonly requestedPage?: string;
  }
}

interface Location {
  readonly href: string;
  readonly pathname: string;
  readonly state: HistoryState;
}

const SIGN_IN = '/sign-in';

/** Leads from a page that needs a session to the sign-in page, which remembers it. */
export function toSignIn({ href, pathname, state }: Location) {
  // Several calls may find out, one after the other, that the session has ended.
  const requestedPage = pathname === SIGN_IN ? pageAfterSignIn({ state }) : href;
  return { to: SIGN_IN, replace: true, state: { requestedPage } } as const;
}

/** The page that was asked for before signing in, or the home page. */
export function pageAfterSignIn({ state }: Pick<Location, 'state'>): string {
  return state.requestedPage ?? '/';
}
