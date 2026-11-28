import type { ErrorCode } from '@portolens/contracts';

import type en from './locales/en.json';

/**
 * Compile-time check: every error code the API may return (ERROR_CODES in @portolens/contracts)
 * has an English message under `errors.<CODE>`. A missing one breaks `npm run typecheck`, and
 * locales.spec.ts keeps French in step with English.
 */
type Expect<Condition extends true> = Condition;

type UntranslatedErrorCodes = Exclude<ErrorCode, keyof (typeof en)['errors']>;

export type EveryErrorCodeIsTranslated = Expect<
  [UntranslatedErrorCodes] extends [never] ? true : false
>;
