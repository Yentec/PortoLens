import type { CalendarDate, Money } from '@portolens/primitives';

import type { Account } from '../domain/account.js';
import type { NameHolder } from './name-holder.js';

export interface AccountWithBalance extends Account {
  /** Sum of the entries up to a day, without the ones of voided operations (ADR 0004). */
  readonly balance: Money;
}

/**
 * The accounts of the workspace of the request, never those of another one (ADR 0009). Queried inside a
 * unit of work. Never `import type` it: decorator metadata needs the runtime class.
 */
export abstract class AccountRepository {
  /** All of them, archived ones included, in the order of their names, with their balance on `day`. */
  abstract findAll(day: CalendarDate): Promise<AccountWithBalance[]>;

  /** @throws NotFoundError */
  abstract find(id: string, day: CalendarDate): Promise<AccountWithBalance>;

  /**
   * The account to change, held until the end of the transaction: another change of it, or an entry that
   * arrives on it, waits.
   *
   * @throws NotFoundError
   */
  abstract load(id: string): Promise<Account>;

  /**
   * The account of an operation that is being written, held as it is until the end of the transaction: its
   * changes wait, the other operations do not. Never change it afterwards: two requests that do it end in
   * a deadlock (`load` is for that).
   *
   * @throws NotFoundError
   */
  abstract hold(id: string): Promise<Account>;

  /**
   * The date of the first entry of an account besides its opening, undefined when it has none. The entries of
   * voided operations do not count (A4).
   */
  abstract findFirstEntryDate(id: string): Promise<CalendarDate | undefined>;

  /** The account with this name, whatever its case, archived or not (K1). */
  abstract findNameHolder(name: string): Promise<NameHolder | undefined>;

  /**
   * Saves the account and its opening, at the same date (A2).
   *
   * @throws AccountNameTakenError when a simultaneous request has just taken the name: look for its
   * holder first, which also tells whether it is archived.
   */
  abstract create(account: Account): Promise<void>;

  /** Saves the name and the archiving of an account that was loaded. Same error as `create`. */
  abstract save(account: Account): Promise<void>;

  /** Saves the opening of an account that was loaded, at the same date in both places (A2). */
  abstract saveOpening(account: Account): Promise<void>;
}
