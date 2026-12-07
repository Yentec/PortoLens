import { describe, expect, it } from 'vitest';
import { readRoleCredentials, RoleCredentialsError, type Environment } from './role-credentials.ts';

const VALID: Environment = {
  DATABASE_ADMIN_URL: 'postgresql://portolens:admin-secret@127.0.0.1:5432/portolens',
  DATABASE_URL: 'postgresql://app_runtime:runtime-secret@127.0.0.1:5432/portolens',
  DATABASE_MIGRATOR_URL: 'postgresql://app_migrator:migrator-secret@127.0.0.1:5432/portolens',
};

function readWith(overrides: Environment): () => unknown {
  return () => readRoleCredentials({ ...VALID, ...overrides });
}

describe('readRoleCredentials', () => {
  it('returns the checked URLs and the role passwords they contain', () => {
    expect(readRoleCredentials(VALID)).toEqual({
      adminUrl: 'postgresql://portolens:admin-secret@127.0.0.1:5432/portolens',
      runtimeUrl: 'postgresql://app_runtime:runtime-secret@127.0.0.1:5432/portolens',
      runtimePassword: 'runtime-secret',
      migratorUrl: 'postgresql://app_migrator:migrator-secret@127.0.0.1:5432/portolens',
      migratorPassword: 'migrator-secret',
    });
  });

  it('decodes percent-encoded passwords', () => {
    const credentials = readRoleCredentials({
      ...VALID,
      DATABASE_URL: 'postgresql://app_runtime:p%40ss%3Aw%2Frd%25@127.0.0.1:5432/portolens',
    });

    expect(credentials.runtimePassword).toBe('p@ss:w/rd%');
  });

  it.each(['DATABASE_ADMIN_URL', 'DATABASE_URL', 'DATABASE_MIGRATOR_URL'])(
    'rejects a missing or blank %s',
    (name) => {
      expect(readWith({ [name]: undefined })).toThrow(`${name} is not set`);
      expect(readWith({ [name]: '  ' })).toThrow(`${name} is not set`);
    },
  );

  it('rejects an invalid URL without repeating its value', () => {
    expect(readWith({ DATABASE_URL: 'app_runtime:secret' })).toThrow(
      new RoleCredentialsError('DATABASE_URL is not a valid URL.'),
    );
  });

  it('rejects a DATABASE_URL that does not connect as app_runtime (a superuser bypasses RLS)', () => {
    expect(
      readWith({ DATABASE_URL: 'postgresql://portolens:secret@127.0.0.1:5432/portolens' }),
    ).toThrow('DATABASE_URL must connect as app_runtime, not as "portolens"');
  });

  it('rejects a DATABASE_MIGRATOR_URL that does not connect as app_migrator', () => {
    expect(
      readWith({
        DATABASE_MIGRATOR_URL: 'postgresql://app_runtime:secret@127.0.0.1:5432/portolens',
      }),
    ).toThrow('DATABASE_MIGRATOR_URL must connect as app_migrator');
  });

  it('rejects a role URL without a password', () => {
    expect(readWith({ DATABASE_URL: 'postgresql://app_runtime@127.0.0.1:5432/portolens' })).toThrow(
      'DATABASE_URL has no password.',
    );
  });

  it('rejects a role URL that targets another database than the administrator URL', () => {
    expect(
      readWith({ DATABASE_MIGRATOR_URL: 'postgresql://app_migrator:secret@127.0.0.1:5432/other' }),
    ).toThrow('DATABASE_MIGRATOR_URL must target the database of DATABASE_ADMIN_URL.');
  });

  it('rejects an invalid percent-encoding without repeating the value', () => {
    expect(
      readWith({ DATABASE_URL: 'postgresql://app_runtime:bad%zz@127.0.0.1:5432/portolens' }),
    ).toThrow(new RoleCredentialsError('DATABASE_URL contains an invalid percent-encoding.'));
  });
});
