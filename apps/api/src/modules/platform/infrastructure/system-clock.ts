import { Injectable } from '@nestjs/common';

import { Clock } from '../application/clock.js';

/** The clock of the machine, in production. */
@Injectable()
export class SystemClock extends Clock {
  now(): Date {
    return new Date();
  }
}
