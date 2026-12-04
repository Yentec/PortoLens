import { describe, expect, it } from 'vitest';
import { shadowDatabaseName, ShadowDatabaseError } from './shadow-database.ts';

function nameFor(url: string): () => string {
  return () => shadowDatabaseName(new URL(url));
}

describe('shadowDatabaseName', () => {
  it('suffixes the database name, so the shadow is never the main database', () => {
    expect(nameFor('postgresql://admin:secret@127.0.0.1:5432/portolens')()).toBe(
      'portolens_shadow',
    );
  });

  it('ignores the query string', () => {
    expect(nameFor('postgresql://admin:secret@127.0.0.1:5432/portolens?sslmode=disable')()).toBe(
      'portolens_shadow',
    );
  });

  it('decodes a percent-encoded database name', () => {
    expect(nameFor('postgresql://admin:secret@127.0.0.1:5432/my%20db')()).toBe('my db_shadow');
  });

  it.each([
    ['no path', 'postgresql://admin:secret@127.0.0.1:5432'],
    ['an empty path', 'postgresql://admin:secret@127.0.0.1:5432/'],
    ['a nested path', 'postgresql://admin:secret@127.0.0.1:5432/a/b'],
  ])('rejects a URL with %s', (_, url) => {
    expect(nameFor(url)).toThrow(
      new ShadowDatabaseError('DATABASE_ADMIN_URL must name a database (e.g. /portolens).'),
    );
  });

  it('rejects a name that PostgreSQL would truncate to 63 bytes', () => {
    const longest = 'd'.repeat(63 - '_shadow'.length);

    expect(nameFor(`postgresql://admin:secret@127.0.0.1:5432/${longest}`)()).toBe(
      `${longest}_shadow`,
    );
    expect(nameFor(`postgresql://admin:secret@127.0.0.1:5432/${longest}d`)).toThrow(
      'longer than 63 bytes',
    );
  });

  it('rejects an invalid percent-encoding', () => {
    expect(nameFor('postgresql://admin:secret@127.0.0.1:5432/bad%zz')).toThrow(
      new ShadowDatabaseError('DATABASE_ADMIN_URL contains an invalid percent-encoding.'),
    );
  });
});
