import { BreachedPasswords } from '../../src/modules/identity/application/breached-passwords.js';

/** Knows a fixed list of breached passwords, and calls no service. */
export class FakeBreachedPasswords extends BreachedPasswords {
  constructor(private readonly breached: readonly string[] = []) {
    super();
  }

  includes(password: string): Promise<boolean> {
    return Promise.resolve(this.breached.includes(password));
  }
}
