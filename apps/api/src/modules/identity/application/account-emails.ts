import { Injectable, Logger } from '@nestjs/common';
import { EMAIL_LINK_PATHS, type Language } from '@portolens/contracts';

import { AppConfig } from '../../../config/app-config.js';
import { type Email, Mailer } from '../../platform/application/mailer.js';
import { EmailQuota } from './email-quota.js';

/** How long the links work. The texts below say "one hour": change both together. */
export const EMAIL_LINK_LIFETIME_SECONDS = 3_600;

/** Who receives the email, and in which language. */
export interface AccountEmailRequest {
  readonly to: string;
  readonly language: Language;
}

/** With the token that proves that the email was received. */
export interface TokenEmailRequest extends AccountEmailRequest {
  readonly token: string;
}

interface EmailContent {
  readonly subject: string;
  readonly introduction: string;
  /** Label of the link. */
  readonly action: string;
  readonly closing: string;
}

/**
 * The only texts for people that the API writes: everything else is translated by the web
 * application (ADR 0014, ADR 0031). A missing language does not compile.
 *
 * They hold no data of the user, not even a name: whoever signs up with the address of someone else
 * cannot make PortoLens send them a text of their choice.
 */
const VERIFY_EMAIL: Record<Language, EmailContent> = {
  en: {
    subject: 'Confirm your email address',
    introduction: 'To finish creating your PortoLens account, confirm your email address:',
    action: 'Confirm my address',
    closing:
      'This link works for one hour. If you did not create an account, ignore this email: nothing will happen.',
  },
  fr: {
    subject: 'Confirmez votre adresse e-mail',
    introduction:
      'Pour terminer la création de votre compte PortoLens, confirmez votre adresse e-mail :',
    action: 'Confirmer mon adresse',
    closing:
      'Ce lien fonctionne pendant une heure. Si vous n’avez pas créé de compte, ignorez cet e-mail : il ne se passera rien.',
  },
};

const RESET_PASSWORD: Record<Language, EmailContent> = {
  en: {
    subject: 'Choose a new password',
    introduction: 'To choose a new password for your PortoLens account:',
    action: 'Choose a new password',
    closing:
      'This link works for one hour. If you did not ask for it, ignore this email: your password stays the same.',
  },
  fr: {
    subject: 'Choisissez un nouveau mot de passe',
    introduction: 'Pour choisir un nouveau mot de passe pour votre compte PortoLens :',
    action: 'Choisir un nouveau mot de passe',
    closing:
      'Ce lien fonctionne pendant une heure. Si vous ne l’avez pas demandé, ignorez cet e-mail : votre mot de passe reste le même.',
  },
};

/** The answer to a sign-up never tells that the address has an account: only its owner learns it. */
const ACCOUNT_EXISTS: Record<Language, EmailContent> = {
  en: {
    subject: 'You already have an account',
    introduction:
      'Someone, probably you, asked to create a PortoLens account with this address, which already has one. You can sign in:',
    action: 'Sign in',
    closing:
      'If you forgot your password, choose a new one from that page. If it was not you, ignore this email: nothing has changed.',
  },
  fr: {
    subject: 'Vous avez déjà un compte',
    introduction:
      'Quelqu’un, sans doute vous, a demandé à créer un compte PortoLens avec cette adresse, qui en a déjà un. Vous pouvez vous connecter :',
    action: 'Me connecter',
    closing:
      'Si vous avez oublié votre mot de passe, choisissez-en un nouveau depuis cette page. Si ce n’était pas vous, ignorez cet e-mail : rien n’a changé.',
  },
};

/** The only sign that the owner of an account gets when someone else has read the link. */
const PASSWORD_CHANGED: Record<Language, EmailContent> = {
  en: {
    subject: 'Your password has been changed',
    introduction:
      'The password of your PortoLens account has just been changed, and every device has been signed out. You can sign in with the new one:',
    action: 'Sign in',
    closing:
      'If it was not you, someone may be reading your emails. Secure your mailbox, then choose another password from that page.',
  },
  fr: {
    subject: 'Votre mot de passe a été modifié',
    introduction:
      'Le mot de passe de votre compte PortoLens vient d’être modifié, et tous les appareils ont été déconnectés. Vous pouvez vous connecter avec le nouveau :',
    action: 'Me connecter',
    closing:
      'Si ce n’était pas vous, quelqu’un lit peut-être vos e-mails. Sécurisez votre messagerie, puis choisissez un autre mot de passe depuis cette page.',
  },
};

/**
 * Sends the emails about an account. Like `Mailer.send`, it returns at once and never throws. An
 * address that has received its share of the hour gets nothing more, and only the logs tell it.
 */
@Injectable()
export class AccountEmails {
  private readonly logger = new Logger(AccountEmails.name);

  constructor(
    private readonly mailer: Mailer,
    private readonly config: AppConfig,
    private readonly quota: EmailQuota,
  ) {}

  sendVerification({ to, language, token }: TokenEmailRequest): void {
    const link = this.linkTo(EMAIL_LINK_PATHS.verifyEmail, token);
    this.send({
      kind: 'verify-email',
      to,
      ...render(VERIFY_EMAIL[language], language, link),
    });
  }

  sendPasswordReset({ to, language, token }: TokenEmailRequest): void {
    const link = this.linkTo(EMAIL_LINK_PATHS.resetPassword, token);
    this.send({
      kind: 'reset-password',
      to,
      ...render(RESET_PASSWORD[language], language, link),
    });
  }

  sendAccountExists({ to, language }: AccountEmailRequest): void {
    this.send({
      kind: 'account-exists',
      to,
      ...render(ACCOUNT_EXISTS[language], language, this.signInLink()),
    });
  }

  /**
   * Outside of the quota: only a valid link causes this email, and whoever stole one must not be able
   * to keep it from the owner by using up the quota first.
   */
  sendPasswordChanged({ to, language }: AccountEmailRequest): void {
    this.mailer.send({
      kind: 'password-changed',
      to,
      ...render(PASSWORD_CHANGED[language], language, this.signInLink()),
    });
  }

  private send(email: Email): void {
    if (!this.quota.take(email.to)) {
      this.logger.warn(`Too many emails to one address in an hour, not sent: ${email.kind}`);
      return;
    }
    this.mailer.send(email);
  }

  private signInLink(): string {
    return `${this.config.appOrigin}${EMAIL_LINK_PATHS.signIn}`;
  }

  /** In the fragment, which a browser never sends to a server (see `EMAIL_LINK_PATHS`). */
  private linkTo(path: string, token: string): string {
    return `${this.config.appOrigin}${path}#${new URLSearchParams({ token }).toString()}`;
  }
}

/** The same content as text and as HTML. The link has no character to escape: it is encoded. */
function render(
  { subject, introduction, action, closing }: EmailContent,
  language: Language,
  link: string,
): Pick<Email, 'subject' | 'text' | 'html'> {
  return {
    subject,
    text: `${introduction}\n\n${link}\n\n${closing}\n`,
    html: [
      '<!doctype html>',
      `<html lang="${language}">`,
      `<head><meta charset="utf-8"><title>${subject}</title></head>`,
      '<body>',
      `<p>${introduction}</p>`,
      `<p><a href="${link}">${action}</a></p>`,
      `<p>${closing}</p>`,
      '</body>',
      '</html>',
    ].join('\n'),
  };
}
