import { Injectable } from '@nestjs/common';

import { Clock } from '../../platform/application/clock.js';

/** Enough to ask again for a lost email, too few to fill the mailbox of someone else. */
const EMAILS_PER_HOUR = 5;
const HOUR_MS = 60 * 60 * 1000;

interface Count {
  emails: number;
  readonly endsAt: number;
}

/**
 * How many emails each address may still receive (ADR 0033). The rate limit does not cover this: the
 * requests may come from many addresses. In memory, like the rate limit (ADR 0026).
 */
@Injectable()
export class EmailQuota {
  /** The hour of an address starts with its first email, so the entries end in insertion order. */
  private readonly counts = new Map<string, Count>();

  constructor(private readonly clock: Clock) {}

  /** Counts one more email to this address. False when it has received its share. */
  take(address: string): boolean {
    const now = this.clock.now().getTime();
    this.forgetBefore(now);
    const count = this.counts.get(address);
    if (count === undefined) {
      this.counts.set(address, { emails: 1, endsAt: now + HOUR_MS });
      return true;
    }
    if (count.emails >= EMAILS_PER_HOUR) {
      return false;
    }
    count.emails += 1;
    return true;
  }

  /** Addresses kept in memory: those of the last hour only. */
  get size(): number {
    return this.counts.size;
  }

  private forgetBefore(now: number): void {
    for (const [address, { endsAt }] of this.counts) {
      if (endsAt > now) {
        return;
      }
      this.counts.delete(address);
    }
  }
}
