import type { TFunction } from 'i18next';

import { ApiError, ApiUnreachableError, UnexpectedResponseError } from './api-errors';

/** What to tell the user about a failed call to the API, in their language (ADR 0014). */
export function errorMessage(error: unknown, t: TFunction): string {
  if (error instanceof ApiError) {
    // `replace` keeps params apart from the options of i18next (`count`, `lng`…).
    return t(`errors.${error.code}`, { replace: error.params });
  }
  if (error instanceof ApiUnreachableError) {
    return t('connection.unreachable');
  }
  if (error instanceof UnexpectedResponseError) {
    return t('connection.unexpectedResponse');
  }
  // A bug of the web app.
  return t('errors.INTERNAL_ERROR');
}
