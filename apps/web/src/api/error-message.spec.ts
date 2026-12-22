import i18next from 'i18next';
import { describe, expect, it } from 'vitest';

import { ApiError, ApiUnreachableError, UnexpectedResponseError } from './api-errors';
import { errorMessage } from './error-message';

const tooManyDecimals = new ApiError({
  type: 'about:blank',
  title: 'Unprocessable Entity',
  status: 422,
  code: 'MONEY_SCALE_EXCEEDED',
  params: { scale: 2 },
  requestId: '01a28e7a-fabf-772f-92bb-ad9e432302b9',
});

describe('errorMessage (ADR 0014)', () => {
  it('translates the code of the API with its params', async () => {
    expect(errorMessage(tooManyDecimals, i18next.t)).toBe(
      'The amount can have at most 2 decimal places.',
    );

    await i18next.changeLanguage('fr');

    expect(errorMessage(tooManyDecimals, i18next.t)).toBe(
      'Le montant ne peut pas avoir plus de 2 décimales.',
    );
  });

  it.each([
    [
      'suggests checking the connection when the API cannot be reached',
      new ApiUnreachableError(),
      'The service cannot be reached. Check your connection, then try again.',
    ],
    [
      'suggests a reload when the page does not understand the API',
      new UnexpectedResponseError(200),
      'The service sent an unexpected answer. Reload the page, then try again.',
    ],
    [
      'does not show the text of any other error',
      new Error('text-SENTINEL'),
      'An unexpected error occurred. Please try again later.',
    ],
  ])('%s', (_label, error, message) => {
    expect(errorMessage(error, i18next.t)).toBe(message);
  });
});
