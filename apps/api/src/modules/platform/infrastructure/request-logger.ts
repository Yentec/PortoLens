import { ConsoleLogger, type ConsoleLoggerOptions, type LogLevel } from '@nestjs/common';

import type { RequestContext } from '../application/request-context.js';

/** Parameter and result of ConsoleLogger.getJsonLogObject (protected, so not reachable by type). */
interface JsonLogOptions {
  context: string;
  logLevel: LogLevel;
  writeStreamType?: 'stdout' | 'stderr';
  errorStack?: unknown;
  params?: Record<string, unknown>;
  error?: Error;
}

interface JsonLogObject {
  [key: string]: unknown;
  level: LogLevel;
  pid: number;
  timestamp: number;
  message: unknown;
}

/**
 * The NestJS console logger, plus the identifier of the request being handled on every line
 * (ADR 0013, ADR 0020): `[Http] [0193c…] GET /api/… 200 12 ms`. Every `Logger` of the code goes
 * through it once `configureApp` installs it; nothing to add by hand. Lines written outside of a
 * request (startup, shutdown, idle connections) have no identifier.
 */
export class RequestLogger extends ConsoleLogger {
  constructor(
    private readonly requestContext: RequestContext,
    options: ConsoleLoggerOptions = {},
  ) {
    super(options);
  }

  protected override formatContext(context: string): string {
    const requestId = this.requestContext.current()?.requestId;
    if (requestId === undefined) {
      return super.formatContext(context);
    }
    const tag = `[${requestId}] `;
    return super.formatContext(context) + (this.options.colors === false ? tag : this.dim(tag));
  }

  /** Used when JSON logs are enabled (hosting, lot 12). */
  protected override getJsonLogObject(message: unknown, options: JsonLogOptions): JsonLogObject {
    const requestId = this.requestContext.current()?.requestId;
    const logObject = super.getJsonLogObject(message, options);
    return requestId === undefined ? logObject : { ...logObject, requestId };
  }

  private dim(text: string): string {
    return `\u001b[2m${text}\u001b[22m`;
  }
}
