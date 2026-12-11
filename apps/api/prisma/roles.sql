-- PostgreSQL roles of the application (ADR 0009, ADR 0010).
--
-- Not a migration: roles belong to the whole cluster and are created by infrastructure, before
-- any migration runs (ADR 0010). Run by `npm run db:roles` (apps/api/scripts/db-roles.ts) as an
-- administrator, in one implicit transaction.
--
-- Idempotent and convergent: each run creates the missing roles, then resets the attributes,
-- memberships and passwords of all of them, so a manual change (BYPASSRLS, a GRANT of another
-- role…) is undone by the next run.
--
-- Passwords come from session settings that the caller sets with bound parameters: they never
-- appear in this file, nor in a statement text assembled by the client.

-- ─── Roles ─────────────────────────────────────────────────────────────────────

DO $create$
DECLARE
  v_role text;
BEGIN
  FOREACH v_role IN ARRAY ARRAY['app_migrator', 'app_runtime', 'app_maintenance'] LOOP
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = v_role) THEN
      EXECUTE format('CREATE ROLE %I', v_role);
    END IF;
  END LOOP;
END
$create$;

DO $attributes$
BEGIN
  -- Owns the schema and runs the migrations. No CREATEDB: the shadow database used by
  -- `prisma migrate dev` is provided separately.
  EXECUTE format(
    'ALTER ROLE app_migrator WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION '
    'NOBYPASSRLS PASSWORD %L',
    current_setting('portolens.migrator_password'));

  -- Used by the application and the integration tests: DML only, never table owner, and
  -- subject to Row-Level Security.
  EXECUTE format(
    'ALTER ROLE app_runtime WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION '
    'NOBYPASSRLS PASSWORD %L',
    current_setting('portolens.runtime_password'));

  -- GDPR purge and expiry jobs (lot 11). It cannot log in until those jobs define what it needs.
  ALTER ROLE app_maintenance WITH NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION
    NOBYPASSRLS PASSWORD NULL;
END
$attributes$;

-- No application role is a member of another role: a member of app_migrator would inherit the
-- table owner's rights and could disable Row-Level Security.
DO $memberships$
DECLARE
  v_grant record;
BEGIN
  FOR v_grant IN
    SELECT granted.rolname AS granted_role, member.rolname AS member_role
      FROM pg_auth_members m
      JOIN pg_roles granted ON granted.oid = m.roleid
      JOIN pg_roles member ON member.oid = m.member
     WHERE member.rolname IN ('app_migrator', 'app_runtime', 'app_maintenance')
  LOOP
    EXECUTE format('REVOKE %I FROM %I CASCADE', v_grant.granted_role, v_grant.member_role);
  END LOOP;
END
$memberships$;

-- ─── Schema ownership (database this script is connected to) ───────────────────
-- Since PostgreSQL 15, the public schema belongs to pg_database_owner and PUBLIC cannot create
-- objects in it. The migrator owns it so that migrations create the tables (it then owns them)
-- and manage their privileges. Databases cloned from this one inherit the ownership.

ALTER SCHEMA public OWNER TO app_migrator;
