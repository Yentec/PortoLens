import { Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common';
import { createTransport } from 'nodemailer';

import { AppConfig } from '../../../config/app-config.js';
import { describeError } from '../application/describe-error.js';
import { type Email, Mailer } from '../application/mailer.js';

/** From the name lookup to the greeting of the server. nodemailer waits for 2 minutes by default. */
const CONNECTION_TIMEOUT_MS = 5_000;

/** Without an answer from the server once connected: 10 minutes by default. */
const SILENCE_TIMEOUT_MS = 10_000;

const SENDER_NAME = 'Portolens';

/** Sends emails to the server of `SMTP_URL`: Mailpit on a development machine (ADR 0031). */
@Injectable()
export class SmtpMailer extends Mailer implements OnApplicationShutdown {
  private readonly logger = new Logger(SmtpMailer.name);
  private readonly transport: ReturnType<typeof createSmtpTransport>;
  private readonly from: { readonly name: string; readonly address: string };
  private readonly pending = new Set<Promise<void>>();

  constructor(config: AppConfig) {
    super();
    this.transport = createSmtpTransport(config.mail.smtp);
    this.from = { name: SENDER_NAME, address: config.mail.from };
  }

  send(email: Email): void {
    const sending = this.deliver(email).finally(() => this.pending.delete(sending));
    this.pending.add(sending);
  }

  /** NestJS calls this hook once the HTTP server is closed: no request can add an email. */
  async onApplicationShutdown(): Promise<void> {
    await Promise.all(this.pending);
  }

  private async deliver({ kind, to, subject, text, html }: Email): Promise<void> {
    try {
      // An object, not a string: nodemailer would look for several recipients in a string.
      await this.transport.sendMail({
        from: this.from,
        to: { name: '', address: to },
        subject,
        text,
        html,
      });
    } catch (error) {
      // The message of the error may hold the address of the recipient.
      this.logger.warn(`Email not sent: ${kind}, ${describeError(error).summary}`);
    }
  }
}

function createSmtpTransport({ host, port, encryption, credentials }: AppConfig['mail']['smtp']) {
  return createTransport({
    host,
    port,
    secure: encryption === 'implicit',
    // Without it, nodemailer goes on in clear when the server does not offer STARTTLS.
    requireTLS: encryption === 'starttls',
    ignoreTLS: encryption === 'none',
    ...(credentials && { auth: { user: credentials.user, pass: credentials.password } }),
    connectionTimeout: CONNECTION_TIMEOUT_MS,
    socketTimeout: SILENCE_TIMEOUT_MS,
  });
}
