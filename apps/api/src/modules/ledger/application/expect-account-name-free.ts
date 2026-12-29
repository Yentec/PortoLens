import type { AccountRepository } from './account.repository.js';
import {
  AccountNameTakenError,
  ArchivedAccountNameTakenError,
} from './account-name-taken.error.js';

/**
 * K1, before an account is written. `accountId` is the one that wants the name: it may have it already,
 * in another case.
 *
 * @throws AccountNameTakenError, ArchivedAccountNameTakenError
 */
export async function expectAccountNameFree(
  accounts: AccountRepository,
  name: string,
  accountId?: string,
): Promise<void> {
  const holder = await accounts.findNameHolder(name);
  if (holder !== undefined && holder.id !== accountId) {
    throw holder.isArchived ? new ArchivedAccountNameTakenError() : new AccountNameTakenError();
  }
}
