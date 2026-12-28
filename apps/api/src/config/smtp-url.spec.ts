import { describe, expect, it } from 'vitest';

import { smtpUrlSchema } from './smtp-url.js';

describe('smtpUrlSchema', () => {
  it('requires STARTTLS from a server on the network', () => {
    expect(smtpUrlSchema.parse('smtp://smtp.example.test')).toEqual({
      host: 'smtp.example.test',
      port: 587,
      encryption: 'starttls',
      credentials: undefined,
    });
  });

  it('uses TLS from the start with smtps://', () => {
    expect(smtpUrlSchema.parse('smtps://smtp.example.test')).toMatchObject({
      port: 465,
      encryption: 'implicit',
    });
  });

  it.each([
    ['smtp://localhost:1025', 'localhost'],
    ['smtp://LOCALHOST:1025', 'localhost'],
    ['smtp://127.0.0.1:1025', '127.0.0.1'],
    ['smtp://[::1]:1025', '::1'],
  ])('sends in clear to this machine only: %s', (url, host) => {
    expect(smtpUrlSchema.parse(url)).toMatchObject({ host, port: 1025, encryption: 'none' });
  });

  it.each([
    'smtp://localhost.example.test',
    'smtp://127.0.0.1.example.test',
    'smtp://10.0.0.5',
    'smtp://[2001:db8::1]',
  ])('does not take %s for this machine', (url) => {
    expect(smtpUrlSchema.parse(url).encryption).toBe('starttls');
  });

  it('decodes the user and the password', () => {
    const { credentials } = smtpUrlSchema.parse('smtps://me%40example.test:p%40ss%3Aw%2Frd@host');

    expect(credentials).toEqual({ user: 'me@example.test', password: 'p@ss:w/rd' });
  });

  it.each([
    ['another scheme', 'https://SENTINEL.example.test'],
    ['something that is not a URL', 'SENTINEL'],
    ['an empty value', ''],
    ['no host', 'smtp://'],
    ['a host that is not one', 'smtp://SENTINEL_host%20'],
    ['port 0', 'smtp://host:0'],
    ['a path', 'smtp://host/SENTINEL'],
    [
      'an option that turns the check of certificates off',
      'smtps://h?tls.rejectUnauthorized=false',
    ],
    ['a fragment, such as a password with a raw "#"', 'smtp://host#SENTINEL'],
    ['a user without a password', 'smtp://SENTINEL@host'],
    ['a password without a user', 'smtp://:SENTINEL@host'],
    ['a password that is badly encoded', 'smtp://user:SENTINEL%zz@host'],
  ])('refuses %s, without repeating the value', (_case, url) => {
    const { error } = smtpUrlSchema.safeParse(url);

    expect(error?.issues).toHaveLength(1);
    expect(error?.message).not.toContain('SENTINEL');
  });
});
