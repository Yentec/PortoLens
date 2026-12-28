import { z } from 'zod';

/** Where and how emails are handed over. */
export interface SmtpServer {
  readonly host: string;
  readonly port: number;
  /**
   * - `implicit`: TLS from the first byte (`smtps://`);
   * - `starttls`: the connection must switch to TLS before anything else, or nothing is sent;
   * - `none`: this machine only (Mailpit).
   */
  readonly encryption: 'implicit' | 'starttls' | 'none';
  /** Contains a password: never log it. */
  readonly credentials: { readonly user: string; readonly password: string } | undefined;
}

const HOST_NAME = /^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/;
const IPV6_HOST = /^\[[0-9a-f:.]+\]$/;
const THIS_MACHINE = /^(?:localhost|127(?:\.\d{1,3}){3}|::1)$/;

/**
 * `smtp://` or `smtps://`, with a user and a password or neither, percent-encoded.
 *
 * Parsed here rather than by nodemailer, which reads options from the query string of the URL:
 * one of them could turn the check of certificates off (ADR 0031). Messages never hold the value.
 */
export const smtpUrlSchema = z.string().transform((value, context): SmtpServer => {
  const server = parseSmtpUrl(value);
  if (typeof server === 'string') {
    context.addIssue({ code: 'custom', message: server });
    return z.NEVER;
  }
  return server;
});

/** The server, or why the URL is refused. */
function parseSmtpUrl(value: string): SmtpServer | string {
  const url = URL.parse(value);
  if (url === null || (url.protocol !== 'smtp:' && url.protocol !== 'smtps:')) {
    return 'Expected a URL that starts with smtp:// or smtps://';
  }
  if (!['', '/'].includes(url.pathname) || url.search !== '' || url.hash !== '') {
    return 'Expected nothing after the host and the port';
  }
  // Not a scheme of the web: the URL parser leaves its host as it is written.
  const written = url.hostname.toLowerCase();
  if (!HOST_NAME.test(written) && !IPV6_HOST.test(written)) {
    return 'Expected a host name or an IP address';
  }
  const host = written.replace(/^\[|\]$/g, '');
  if (url.port === '0') {
    return 'Expected a port from 1 to 65535';
  }
  if ((url.username === '') !== (url.password === '')) {
    return 'Expected both a user and a password, or neither';
  }

  let credentials: SmtpServer['credentials'];
  try {
    credentials =
      url.username === ''
        ? undefined
        : Object.freeze({
            user: decodeURIComponent(url.username),
            password: decodeURIComponent(url.password),
          });
  } catch {
    return 'Expected a percent-encoded user and password';
  }

  const implicit = url.protocol === 'smtps:';
  return Object.freeze({
    host,
    port: url.port === '' ? (implicit ? 465 : 587) : Number(url.port),
    encryption: implicit ? 'implicit' : THIS_MACHINE.test(host) ? 'none' : 'starttls',
    credentials,
  });
}
