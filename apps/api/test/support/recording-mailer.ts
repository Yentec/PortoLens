import { type Email, Mailer } from '../../src/modules/platform/application/mailer.js';

/** Keeps the emails instead of sending them. `startTestApp` installs one: `app.get(Mailer)`. */
export class RecordingMailer extends Mailer {
  readonly sent: Email[] = [];

  send(email: Email): void {
    this.sent.push(email);
  }
}
