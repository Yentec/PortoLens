import { z } from 'zod';

import { type SmtpServer, smtpUrlSchema } from './smtp-url.js';
import { isThisMachine } from './this-machine.js';

/**
 * Exactly what a browser sends in `Origin`: no path, no final slash, no default port, lower case.
 * HTTPS, except on this machine: the session cookie and the links of the emails need it.
 */
function isWebOrigin(value: string): boolean {
  const url = URL.parse(value);
  return (
    url?.origin === value &&
    (url.protocol === 'https:' || (url.protocol === 'http:' && isThisMachine(url.hostname)))
  );
}

/**
 * Environment variables read by the API, validated once at startup (`.claude/rules/api.md`).
 * Each step adds the variables it consumes; document every new one in `.env.example`.
 * Unknown variables are ignored: the process environment holds many unrelated ones.
 */
const environmentSchema = z.object({
  // Digits only: `Number()` alone would accept "", "0x10" or " 3000". An empty PORT is an error,
  // not the default, so that a half-edited .env never goes unnoticed.
  PORT: z
    .string()
    .regex(/^\d+$/)
    .transform(Number)
    .pipe(z.number().min(1).max(65_535))
    .default(3000),
  // The runtime role (app_runtime, ADR 0009). The password is part of the URL: it must never be
  // logged, which is why errors carry Zod messages only (they never include the received value).
  DATABASE_URL: z.url({ protocol: /^postgresql$/ }),
  // Connections of one API process. Their total over the processes must stay below the limit of
  // the server (max_connections, 100 by default), which also serves migrations and maintenance.
  DATABASE_POOL_SIZE: z
    .string()
    .regex(/^\d+$/)
    .transform(Number)
    .pipe(z.number().min(1).max(100))
    .default(10),
  // Requests accepted from one address each minute, all routes together (ADR 0026).
  RATE_LIMIT_PER_MINUTE: z
    .string()
    .regex(/^\d+$/)
    .transform(Number)
    .pipe(z.number().min(1).max(10_000))
    .default(300),
  // Among them, those that try a password or a link (ADR 0033).
  AUTH_RATE_LIMIT_PER_MINUTE: z
    .string()
    .regex(/^\d+$/)
    .transform(Number)
    .pipe(z.number().min(1).max(10_000))
    .default(10),
  // Emails (ADR 0031). Both are required: a default would let a server start and lose them.
  SMTP_URL: smtpUrlSchema,
  // An address alone; the name is always Portolens.
  MAIL_FROM: z.email(),
  // Signs the session cookies and the tokens of the verification emails (ADR 0032). Changing it
  // signs everyone out.
  AUTH_SECRET: z.string().min(32),
  // Where people open the web application: the links of the emails start with it (ADR 0031).
  APP_ORIGIN: z.string().refine(isWebOrigin, {
    message: 'Expected an origin such as https://app.example.com, with nothing after the host',
  }),
});

/**
 * Validated configuration of the API, grouped by concern and independent of the variable names.
 *
 * An abstract class rather than an interface: it doubles as the NestJS injection token, so
 * consumers declare `constructor(private readonly config: AppConfig) {}`.
 * Never `import type` it where it is injected: decorator metadata needs the runtime class.
 */
export abstract class AppConfig {
  abstract readonly port: number;
  abstract readonly database: {
    /** Connection URL of the runtime role. Contains a password: never log it. */
    readonly url: string;
    /** Maximum number of connections opened by this process. */
    readonly poolSize: number;
  };
  abstract readonly rateLimit: {
    /** Requests accepted from one address each minute. */
    readonly requestsPerMinute: number;
    /** Among them, those that try a password or an emailed link. */
    readonly authenticationsPerMinute: number;
  };
  abstract readonly mail: {
    /** Contains a password: never log it. */
    readonly smtp: SmtpServer;
    /** Address of the sender. */
    readonly from: string;
  };
  abstract readonly auth: {
    /** Never log it. */
    readonly secret: string;
  };
  /** Origin of the web application, without a final slash. */
  abstract readonly appOrigin: string;
}

/** One invalid variable: its name and why it was rejected, never its value. */
export interface ConfigIssue {
  readonly variable: string;
  readonly message: string;
}

/** The environment does not describe a valid configuration: the API must not start. */
export class InvalidConfigError extends Error {
  override readonly name = 'InvalidConfigError';

  constructor(readonly issues: readonly ConfigIssue[]) {
    super(
      [
        'Invalid configuration, the API does not start:',
        ...issues.map((issue) => `- ${issue.variable}: ${issue.message}`),
      ].join('\n'),
    );
  }
}

/**
 * Validates the environment and returns a frozen configuration.
 * Called once by main.ts with `process.env`, and by tests with a literal environment.
 *
 * @throws InvalidConfigError listing every invalid variable (not only the first one).
 */
export function loadConfig(environment: Readonly<Record<string, string | undefined>>): AppConfig {
  const result = environmentSchema.safeParse(environment);
  if (!result.success) {
    throw new InvalidConfigError(
      result.error.issues.map((issue) => ({
        variable: issue.path.map(String).join('.'),
        message: issue.message,
      })),
    );
  }

  const {
    PORT,
    DATABASE_URL,
    DATABASE_POOL_SIZE,
    RATE_LIMIT_PER_MINUTE,
    AUTH_RATE_LIMIT_PER_MINUTE,
    SMTP_URL,
    MAIL_FROM,
    AUTH_SECRET,
    APP_ORIGIN,
  } = result.data;
  return Object.freeze({
    port: PORT,
    database: Object.freeze({ url: DATABASE_URL, poolSize: DATABASE_POOL_SIZE }),
    rateLimit: Object.freeze({
      requestsPerMinute: RATE_LIMIT_PER_MINUTE,
      authenticationsPerMinute: AUTH_RATE_LIMIT_PER_MINUTE,
    }),
    mail: Object.freeze({ smtp: SMTP_URL, from: MAIL_FROM }),
    auth: Object.freeze({ secret: AUTH_SECRET }),
    appOrigin: APP_ORIGIN,
  });
}
