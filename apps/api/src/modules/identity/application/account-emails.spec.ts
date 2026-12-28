import { LANGUAGES } from '@portolens/contracts';
import { Logger } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { FixedClock } from '../../../../test/support/fixed-clock.js';
import { RecordingMailer } from '../../../../test/support/recording-mailer.js';
import { testConfig } from '../../../../test/support/test-config.js';
import type { Email } from '../../platform/application/mailer.js';
import { AccountEmails } from './account-emails.js';
import { EmailQuota } from './email-quota.js';

const TO = 'someone@example.test';

describe('AccountEmails', () => {
  let mailer: RecordingMailer;
  let emails: AccountEmails;

  beforeEach(() => {
    mailer = new RecordingMailer();
    emails = new AccountEmails(
      mailer,
      testConfig({ APP_ORIGIN: 'https://app.example.test' }),
      new EmailQuota(new FixedClock('2026-12-28T10:00:00Z')),
    );
  });

  function onlyEmail(): Email {
    expect(mailer.sent).toHaveLength(1);
    return mailer.sent[0] as Email;
  }

  it('asks to confirm an address', () => {
    emails.sendVerification({ to: TO, language: 'fr', token: 'aB3.c-D_4' });

    expect(onlyEmail()).toMatchObject({
      kind: 'verify-email',
      to: TO,
      subject: 'Confirmez votre adresse e-mail',
      text: [
        'Pour terminer la création de votre compte PortoLens, confirmez votre adresse e-mail :',
        'https://app.example.test/verify-email#token=aB3.c-D_4',
        'Ce lien fonctionne pendant une heure. Si vous n’avez pas créé de compte, ignorez cet e-mail : il ne se passera rien.\n',
      ].join('\n\n'),
    });
  });

  it('offers to choose a new password', () => {
    emails.sendPasswordReset({ to: TO, language: 'en', token: 'aB3' });

    expect(onlyEmail()).toMatchObject({
      kind: 'reset-password',
      to: TO,
      subject: 'Choose a new password',
      text: [
        'To choose a new password for your PortoLens account:',
        'https://app.example.test/reset-password#token=aB3',
        'This link works for one hour. If you did not ask for it, ignore this email: your password stays the same.\n',
      ].join('\n\n'),
    });
  });

  it('tells the owner of an address that it already has an account, without any token', () => {
    emails.sendAccountExists({ to: TO, language: 'en' });

    expect(onlyEmail()).toMatchObject({
      kind: 'account-exists',
      to: TO,
      subject: 'You already have an account',
      text: [
        'Someone, probably you, asked to create a PortoLens account with this address, which already has one. You can sign in:',
        'https://app.example.test/sign-in',
        'If you forgot your password, choose a new one from that page. If it was not you, ignore this email: nothing has changed.\n',
      ].join('\n\n'),
    });
  });

  it('tells that the password was changed, without any token, even over the quota', () => {
    vi.spyOn(Logger.prototype, 'warn').mockReturnValue(undefined);
    for (let count = 0; count < 6; count += 1) {
      emails.sendAccountExists({ to: TO, language: 'en' });
    }
    mailer.sent.length = 0;

    emails.sendPasswordChanged({ to: TO, language: 'en' });

    expect(onlyEmail()).toMatchObject({
      kind: 'password-changed',
      to: TO,
      subject: 'Your password has been changed',
      text: [
        'The password of your PortoLens account has just been changed, and every device has been signed out. You can sign in with the new one:',
        'https://app.example.test/sign-in',
        'If it was not you, someone may be reading your emails. Secure your mailbox, then choose another password from that page.\n',
      ].join('\n\n'),
    });
  });

  it('sends five emails an hour to one address, whatever they say, and logs the others', () => {
    const warn = vi.spyOn(Logger.prototype, 'warn').mockReturnValue(undefined);
    for (let count = 0; count < 2; count += 1) {
      emails.sendVerification({ to: TO, language: 'en', token: 'aB3' });
      emails.sendPasswordReset({ to: TO, language: 'en', token: 'aB3' });
      emails.sendAccountExists({ to: TO, language: 'en' });
    }

    expect(mailer.sent).toHaveLength(5);
    // Neither the address nor the link.
    expect(warn.mock.calls).toEqual([
      ['Too many emails to one address in an hour, not sent: account-exists'],
    ]);
    emails.sendAccountExists({ to: 'another@example.test', language: 'en' });
    expect(mailer.sent).toHaveLength(6);
  });

  it.each(
    LANGUAGES.flatMap((language) => [
      { language, send: 'sendVerification' as const },
      { language, send: 'sendPasswordReset' as const },
      { language, send: 'sendAccountExists' as const },
      { language, send: 'sendPasswordChanged' as const },
    ]),
  )('says the same in HTML as in text ($language, $send)', ({ language, send }) => {
    emails[send]({ to: TO, language, token: 'aB3' });

    const { subject, text, html } = onlyEmail();
    const [introduction, link, closing] = text.trim().split('\n\n');

    expect(html).toContain(`<html lang="${language}">`);
    expect(html).toContain(`<title>${subject}</title>`);
    expect(html).toContain(`<p>${introduction}</p>\n<p><a href="${link}">`);
    expect(html).toContain(`</a></p>\n<p>${closing}</p>`);
  });

  it('keeps the token out of what a browser sends to a server', () => {
    emails.sendVerification({ to: TO, language: 'en', token: 'SENTINEL' });

    const link = new URL(onlyEmail().text.split('\n\n')[1] ?? '');
    expect(link.pathname + link.search).toBe('/verify-email');
    expect(link.hash).toBe('#token=SENTINEL');
  });

  it('encodes a token that would break out of the link', () => {
    const token = `"><b>&'#`;
    emails.sendPasswordReset({ to: TO, language: 'en', token });

    const { text, html } = onlyEmail();
    const link = text.split('\n\n')[1] ?? '';
    expect(html).toContain(`<a href="${link}">`);
    expect(link).toMatch(/^[\w:/.#=%-]+$/);
    expect(new URLSearchParams(new URL(link).hash.slice(1)).get('token')).toBe(token);
  });
});
