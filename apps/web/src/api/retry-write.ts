import { ApiUnreachableError } from './api-errors';

/**
 * A write is sent again once, when nobody knows whether the API received it (ADR 0027). Its idempotency key
 * or its version makes this safe.
 */
export function retryWrite(failureCount: number, error: Error): boolean {
  return failureCount === 0 && error instanceof ApiUnreachableError;
}
