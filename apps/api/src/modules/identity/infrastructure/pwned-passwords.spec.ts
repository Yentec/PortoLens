import { createHash } from 'node:crypto';
import { createServer, type RequestListener, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import { Logger } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from 'vitest';

import { PwnedPasswords } from './pwned-passwords.js';

const PASSWORD = 'SENTINEL password';
const OTHER_LINE = `${'0'.repeat(35)}:12`;

function sha1(text: string): string {
  return createHash('sha1').update(text).digest('hex').toUpperCase();
}

/** The line of the service for a password. */
function lineFor(password: string, count: number): string {
  return `${sha1(password).slice(5)}:${count}`;
}

// A local HTTP server stands for the service: fetch, its timeout and its errors are the real ones.
describe('PwnedPasswords', () => {
  let server: Server;
  let answer: RequestListener;
  let requests: { url: string | undefined; padding: string | string[] | undefined }[];
  let askedUrls: string[];
  let warnings: MockInstance<Logger['warn']>;

  beforeEach(async () => {
    requests = [];
    askedUrls = [];
    server = createServer((request, response) => {
      requests.push({ url: request.url, padding: request.headers['add-padding'] });
      answer(request, response);
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;

    const realFetch = globalThis.fetch;
    vi.spyOn(globalThis, 'fetch').mockImplementation((url, init) => {
      const asked = new URL(url as string);
      askedUrls.push(asked.href);
      return realFetch(`http://127.0.0.1:${port}${asked.pathname}`, init);
    });
    warnings = vi.spyOn(Logger.prototype, 'warn').mockReturnValue(undefined);
  });

  afterEach(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  });

  function answerWith(...lines: string[]): void {
    answer = (_request, response) => response.end(lines.join('\r\n'));
  }

  function loggedLines(): unknown[] {
    return warnings.mock.calls.map(([line]) => line as unknown);
  }

  it('finds a password seen in a breach, even once', async () => {
    answerWith(OTHER_LINE, lineFor(PASSWORD, 1));

    expect(await new PwnedPasswords().includes(PASSWORD)).toBe(true);
  });

  it('accepts a password that is not in the answer', async () => {
    answerWith(OTHER_LINE, lineFor('another password', 5));

    expect(await new PwnedPasswords().includes(PASSWORD)).toBe(false);
    expect(warnings).not.toHaveBeenCalled();
  });

  it('sends 5 digits of the SHA-1 and nothing else, and asks for padding', async () => {
    answerWith(OTHER_LINE);

    await new PwnedPasswords().includes(PASSWORD);

    const prefix = sha1(PASSWORD).slice(0, 5);
    expect(askedUrls).toEqual([`https://api.pwnedpasswords.com/range/${prefix}`]);
    expect(requests).toEqual([{ url: `/range/${prefix}`, padding: 'true' }]);
  });

  it('does not take a padding line, seen 0 times, for a breach', async () => {
    answerWith(lineFor(PASSWORD, 0));

    expect(await new PwnedPasswords().includes(PASSWORD)).toBe(false);
    expect(warnings).not.toHaveBeenCalled();
  });

  it('looks for the normalised password, the one that is hashed', async () => {
    const composed = 'mot de passe préféré'.normalize('NFC');
    answerWith(lineFor(composed, 3));

    expect(await new PwnedPasswords().includes(composed.normalize('NFD'))).toBe(true);
  });

  it.each<[string, RequestListener, string]>([
    ['answers an error', (_, response) => response.writeHead(503).end(), 'HTTP 503'],
    ['answers a web page', (_, response) => response.end('<html></html>'), 'unexpected content'],
    ['answers nothing', (_, response) => response.end(), 'unexpected content'],
    [
      'sends elsewhere',
      (_, response) => response.writeHead(302, { Location: 'https://example.test/' }).end(),
      'Error',
    ],
    ['cuts the connection', (request) => request.socket.destroy(), 'SocketError (UND_ERR_SOCKET)'],
  ])('accepts the password and warns when the service %s', async (_case, listener, reason) => {
    answer = listener;

    expect(await new PwnedPasswords().includes(PASSWORD)).toBe(false);
    expect(loggedLines()).toEqual([
      `Password accepted without looking for it in breaches: ${reason}`,
    ]);
  });

  it('gives up after 2 s, even in the middle of an answer', async () => {
    answer = (_request, response) => {
      response.write(`${OTHER_LINE}\r\n`);
    };
    const start = performance.now();

    expect(await new PwnedPasswords().includes(PASSWORD)).toBe(false);
    expect(performance.now() - start).toBeLessThan(3_000);
    expect(loggedLines()).toEqual([
      'Password accepted without looking for it in breaches: no answer in time',
    ]);
  });
});
