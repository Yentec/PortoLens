import { Logger } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from 'vitest';

import { type FakeSmtp, startFakeSmtp } from '../../../../test/support/fake-smtp.js';
import { testConfig } from '../../../../test/support/test-config.js';
import type { AppConfig } from '../../../config/app-config.js';
import type { Email } from '../application/mailer.js';
import { SmtpMailer } from './smtp-mailer.js';

const LINK = `http://localhost:5173/page#token=SENTINEL${'aB3-_'.repeat(60)}`;

const EMAIL: Email = {
  kind: 'verify-email',
  to: 'sentinel@example.test',
  subject: 'Vérifiez votre adresse',
  text: `Bonjour,\n\n${LINK}`,
  html: `<p><a href="${LINK}">Vérifier</a></p>`,
};

describe('SmtpMailer', () => {
  let smtp: FakeSmtp;
  let mailer: SmtpMailer;
  let warnings: MockInstance<Logger['warn']>;

  beforeEach(() => {
    warnings = vi.spyOn(Logger.prototype, 'warn').mockReturnValue(undefined);
  });

  afterEach(async () => {
    await smtp.close();
    await mailer.onApplicationShutdown();
  });

  async function start(
    server: Parameters<typeof startFakeSmtp>[0],
    options: { login?: string; encryption?: AppConfig['mail']['smtp']['encryption'] } = {},
  ): Promise<void> {
    smtp = await startFakeSmtp(server);
    const config = testConfig({ SMTP_URL: `smtp://${options.login ?? ''}127.0.0.1:${smtp.port}` });
    const { mail } = config;
    // Only a server of the network gets another encryption, and there is none in a test.
    const encryption = options.encryption ?? mail.smtp.encryption;
    mailer = new SmtpMailer({ ...config, mail: { ...mail, smtp: { ...mail.smtp, encryption } } });
  }

  /** Sends the email, waits for the outcome and returns the logged lines. */
  async function sendAndWait(): Promise<unknown[]> {
    mailer.send(EMAIL);
    await mailer.onApplicationShutdown();
    return warnings.mock.calls.map(([line]) => line as unknown);
  }

  it('hands the email over, from Portolens, as text and as HTML', async () => {
    await start({});

    expect(await sendAndWait()).toEqual([]);

    expect(smtp.commands).toContain('MAIL FROM:<no-reply@portolens.test>');
    expect(smtp.commands).toContain('RCPT TO:<sentinel@example.test>');
    expect(smtp.messages).toHaveLength(1);
    const [message] = smtp.messages;
    expect(message).toContain('From: Portolens <no-reply@portolens.test>');
    expect(message).toContain('Content-Type: text/plain; charset=utf-8');
    expect(message).toContain('Content-Type: text/html; charset=utf-8');
  });

  it('logs in with the decoded password', async () => {
    await start({}, { login: 'user:p%40ss@' });

    await sendAndWait();

    const plain = Buffer.from('\0user\0p@ss').toString('base64');
    expect(smtp.commands).toContain(`AUTH PLAIN ${plain}`);
  });

  it('returns before the email is sent, and closes only afterwards', async () => {
    await start({ holdMessages: true });
    let closed = false;

    mailer.send(EMAIL);
    expect(smtp.commands).toEqual([]);

    await expect.poll(() => smtp.messages).toHaveLength(1);
    const closing = mailer.onApplicationShutdown().then(() => {
      closed = true;
    });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(closed).toBe(false);

    smtp.release();
    await closing;
    expect(warnings).not.toHaveBeenCalled();
  });

  it('logs a refused recipient without the address nor the link', async () => {
    await start({ refuse: true });

    expect(await sendAndWait()).toEqual(['Email not sent: verify-email, Error (EENVELOPE)']);
  });

  it('sends nothing in clear, password included, when STARTTLS is required but missing', async () => {
    await start({}, { login: 'user:secret@', encryption: 'starttls' });

    expect(await sendAndWait()).toEqual(['Email not sent: verify-email, Error (ETLS)']);
    expect(smtp.commands.filter((command) => /^(AUTH|MAIL|RCPT|DATA)/.test(command))).toEqual([]);
  });

  it('starts with TLS when the encryption is implicit', async () => {
    await start({ silent: true }, { encryption: 'implicit' });

    mailer.send(EMAIL);

    // A client without TLS waits for the greeting instead of speaking first.
    await expect.poll(() => smtp.firstBytes()).toEqual([0x16, 0x03]);
  });

  it('gives up after 10 s on a server that stops answering once connected', async () => {
    await start({ holdMessages: true });
    const begin = performance.now();

    expect(await sendAndWait()).toEqual(['Email not sent: verify-email, Error (ETIMEDOUT)']);
    expect(performance.now() - begin).toBeLessThan(11_000);
  });

  it('gives up after 5 s on a server that never greets', async () => {
    await start({ silent: true });
    const begin = performance.now();

    expect(await sendAndWait()).toEqual(['Email not sent: verify-email, Error (ETIMEDOUT)']);
    expect(performance.now() - begin).toBeLessThan(6_000);
  });
});
