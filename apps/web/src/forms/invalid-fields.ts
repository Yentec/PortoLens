import { createContext, useContext } from 'react';

/** The names of the fields of the form that the user has to correct. */
export const InvalidFields = createContext<ReadonlySet<string>>(new Set());

export function useIsInvalid(name: string): boolean {
  return useContext(InvalidFields).has(name);
}
