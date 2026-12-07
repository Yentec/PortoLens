/**
 * Reads and checks the connection URLs used to create the database roles (ADR 0009).
 *
 * Each role has one URL (see .env.example). The roles script takes the role passwords from the
 * URLs, so they are defined once. It refuses a URL whose user is not the expected role: a
 * DATABASE_URL pointing to a superuser would silently bypass Row-Level Security.
 */

export const RUNTIME_ROLE = 'app_runtime';
export const MIGRATOR_ROLE = 'app_migrator';

export interface RoleCredentials {
  /** Administrator connection (local and CI only): creates the roles. */
  readonly adminUrl: string;
  readonly migratorUrl: string;
  readonly migratorPassword: string;
  readonly runtimeUrl: string;
  readonly runtimePassword: string;
}

export type Environment = Readonly<Record<string, string | undefined>>;

export class RoleCredentialsError extends Error {
  override readonly name = 'RoleCredentialsError';
}

export function readRoleCredentials(env: Environment): RoleCredentials {
  const admin = parseUrl(env, 'DATABASE_ADMIN_URL');
  const runtime = parseUrl(env, 'DATABASE_URL');
  const migrator = parseUrl(env, 'DATABASE_MIGRATOR_URL');

  return {
    adminUrl: admin.href,
    runtimeUrl: runtime.href,
    runtimePassword: roleUrlPassword(runtime, 'DATABASE_URL', RUNTIME_ROLE, admin),
    migratorUrl: migrator.href,
    migratorPassword: roleUrlPassword(migrator, 'DATABASE_MIGRATOR_URL', MIGRATOR_ROLE, admin),
  };
}

function parseUrl(env: Environment, name: string): URL {
  const value = env[name];
  if (value === undefined || value.trim() === '') {
    throw new RoleCredentialsError(`${name} is not set (see .env.example).`);
  }
  try {
    return new URL(value);
  } catch {
    // The value holds a password: never repeat it in the message.
    throw new RoleCredentialsError(`${name} is not a valid URL.`);
  }
}

function roleUrlPassword(url: URL, name: string, expectedRole: string, admin: URL): string {
  // URL keeps the user and password percent-encoded (e.g. "@" is "%40"): decode them.
  const user = decode(url.username, name);
  if (user !== expectedRole) {
    throw new RoleCredentialsError(
      `${name} must connect as ${expectedRole}, not as "${user}" (ADR 0009).`,
    );
  }
  if (url.pathname !== admin.pathname) {
    // The script makes app_migrator the schema owner in the database of DATABASE_ADMIN_URL.
    throw new RoleCredentialsError(`${name} must target the database of DATABASE_ADMIN_URL.`);
  }
  const password = decode(url.password, name);
  if (password === '') {
    throw new RoleCredentialsError(`${name} has no password.`);
  }
  return password;
}

function decode(component: string, name: string): string {
  try {
    return decodeURIComponent(component);
  } catch {
    throw new RoleCredentialsError(`${name} contains an invalid percent-encoding.`);
  }
}
