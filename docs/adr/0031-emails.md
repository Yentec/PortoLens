# 0031. Emails

- Status: Accepted
- Date: 2026-12-28

## Context

Sign-up and forgotten passwords need emails (0013). Nothing sends any yet, and 0014 says that the
backend never returns display text. Checked with Better Auth
1.7.32, nodemailer 11.4.1 and 10.6.11, Mailpit 1.35.1, and SMTP servers that fail on purpose:

- **Better Auth waits for the email before it answers**, unless told otherwise. With an email that
  takes 150 ms, asking for a new password takes 155 ms for a known address and 0.3 ms for an unknown
  one: the answers are identical, their duration is not. Without waiting, both take 0.3 ms or less.
- When a server refuses a recipient, the error of nodemailer holds the address.
- nodemailer waits up to 2 minutes for a connection and 10 minutes for an answer. When the server
  does not offer STARTTLS, it goes on in clear unless `requireTLS` is set. It reads options from the
  query string of a connection URL.
- nodemailer 11 refuses a recipient that contains a line break; 10.6.11 sends the message.

## Decision

### Port

- `Mailer` (`platform/application`), implemented by `SmtpMailer` (`platform/infrastructure`).
- **`send(email): void` returns at once.** There is no promise, so no caller can wait for it by
  mistake and reveal through the duration of a response that an address has an account.
- A failure never reaches the caller. It is logged as a warning with the `kind` of the email and
  `describeError`: never the address, the subject nor the link.
- **No retry, no queue.** An email lost to an outage or to a stop of the process is asked for again
  by the user.
- `app.close()` waits for the emails being sent, also when the host stops the process: the API
  listens to `SIGTERM`.

### SMTP

- **nodemailer**, pinned exactly: MIME encoding and SMTP are tricky to write, it has no dependency and
  is actively maintained (0003).
- 5 s to connect, greeting included, then 10 s without an answer.
- `SMTP_URL` and `MAIL_FROM` are **required**, without a default: a server that would start without
  them would lose every email.
- `smtps://` uses TLS from the start. `smtp://` requires STARTTLS, **except to this machine**
  (`localhost`, `127.0.0.0/8`, `::1`): neither a password nor a link crosses a network in clear.
- The API parses `SMTP_URL` itself and refuses a path, a query string or a fragment, so that a URL
  cannot turn the check of certificates off.

### Content

- **The API writes the text of the emails**, the only text for people it produces: the web application
  is not there when they are sent. Everything else still follows 0014.
- Four emails, in `AccountEmails` (module `identity`): confirm an address, choose a new password, "you
  already have an account" and "your password has been changed" (0033). The links of the first two hold a token and work for one hour.
- One TypeScript record per email with an entry per language, without a library: a missing translation
  does not compile. The languages (`LANGUAGES`) move to `packages/contracts`, shared with the web.
  The request that causes an email says its language (0030).
- **No data of the user in the text**, not even a name: whoever signs up with the address of someone
  else cannot make Portolens send them a text of their choice.
- Text and simple HTML, made from the same sentences. No image, no style, no tracking.

### Links

- They open a page of the web application (0029), with the token in the **fragment**:
  `APP_ORIGIN/verify-email#token=…`. A browser never sends the fragment to a server: the token reaches
  neither the access logs nor the `Referer` header. The page reads it and sends it to the API.
- The paths (`EMAIL_LINK_PATHS`) are in `packages/contracts`: the API writes them, the web serves them.
- `APP_ORIGIN` is required, and is exactly what a browser sends in `Origin`: no path, no final slash,
  no default port. HTTPS, except on this machine.

### Local machine and tests

- Mailpit in `compose.yaml`, started by `npm run db:up`, on localhost only. It delivers nothing and
  forgets the messages when it stops.
- Tests never need it, and the CI does not run it: `startTestApp` installs a `RecordingMailer`, and
  `SmtpMailer` is tested against a small SMTP server written for it.

## Alternatives considered

- **`send` returning a promise**: each caller would have to remember not to wait for it.
- **The background tasks of Better Auth**: they cover its own emails only, not those we may add.
- **A queue in the database**: retries, but it stores links that open an account, and needs
  background jobs. To reconsider with them (lot 11).
- **nodemailer 10.6.11**: already replaced, and less strict on addresses.
- **The HTTP API of a provider** (Resend and others): ties the choice of a provider to this lot, and
  cannot be tried on Mailpit.
- **The token in the query string**: works without JavaScript, but ends in the logs of every server
  that serves the page.
- **i18next, or a template library** (MJML, React Email): a dependency for four short texts.
- **Text only**: shows a link of several hundred characters, the token of a verification being a JWT
  (0029).
- **Sending in clear by default, TLS by configuration**: a forgotten setting would go unnoticed.

## Consequences

- An outage of the SMTP server shows only in the logs: watching them comes with the deployment
  (lot 12), like the choice of the provider, SPF and DKIM.
- The pages opened by the links need JavaScript, like the rest of the application.
- A relay on a private network without TLS is refused.
- Dependabot does not update the Mailpit image of `compose.yaml`: bump it by hand.
