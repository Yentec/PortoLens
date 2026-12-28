import { Injectable } from '@nestjs/common';
import { EMAIL_LINK_PATHS, type Language } from '@portolens/contracts';

import { AppConfig } from '../../../config/app-config.js';
import { type Email, Mailer } from '../../platform/application/mailer.js';

/** How long the links work. The texts below say "one hour": change both together. */
export const EMAIL_LINK_LIFETIME_SECONDS = 3_600;

/** Who receives the email, in which language, and the token that proves it was received. */
export interface AccountEmailRequest {
  readonly to: string;
  readonly language: Language;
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

/** Sends the emails about an account. Like `Mailer.send`, it returns at once and never throws. */
@Injectable()
export class AccountEmails {
  constructor(
    private readonly mailer: Mailer,
    private readonly config: AppConfig,
  ) {}

  sendVerification({ to, language, token }: AccountEmailRequest): void {
    const link = this.linkTo(EMAIL_LINK_PATHS.verifyEmail, token);
    this.mailer.send({
      kind: 'verify-email',
      to,
      ...render(VERIFY_EMAIL[language], language, link),
    });
  }

  sendPasswordReset({ to, language, token }: AccountEmailRequest): void {
    const link = this.linkTo(EMAIL_LINK_PATHS.resetPassword, token);
    this.mailer.send({
      kind: 'reset-password',
      to,
      ...render(RESET_PASSWORD[language], language, link),
    });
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
