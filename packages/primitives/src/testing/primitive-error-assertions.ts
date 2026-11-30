// Test helpers only: excluded from the build (tsconfig.build.json), never exported by index.ts.
import { expect } from 'vitest';

import { PrimitiveError, type PrimitiveErrorCode } from '../primitive-error.js';

/** Runs `action` and returns the PrimitiveError it throws; fails if it throws nothing or something else. */
export function catchPrimitiveError(action: () => unknown): PrimitiveError {
  try {
    action();
  } catch (error) {
    if (error instanceof PrimitiveError) {
      return error;
    }
    throw error;
  }
  throw new Error('Expected a PrimitiveError, but nothing was thrown.');
}

/** Asserts that `action` throws a PrimitiveError with `code`, and returns it for further checks. */
export function expectRejected(action: () => unknown, code: PrimitiveErrorCode): PrimitiveError {
  const error = catchPrimitiveError(action);
  expect(error.code).toBe(code);
  return error;
}
