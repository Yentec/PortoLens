-- Row-Level Security and privileges of the application role (ADR 0009, ADR 0010).
-- Hand-written. Roles are created by `npm run db:roles` (prisma/roles.sql), not here.
--
-- Each request runs in a transaction that sets app.workspace_id and app.user_id with
-- set_config(..., true). Without them, every policy matches no row: access is denied by default.
--
-- The policies have no TO clause and RLS is forced: they also apply to app_migrator, the table
-- owner. A future data migration must set the context or lift FORCE while it runs.
--
-- Prisma does not run a migration in one transaction: BEGIN/COMMIT makes it all or nothing.

BEGIN;

-- ─── Request context ───────────────────────────────────────────────────────────
-- current_setting(..., true) returns NULL when the setting was never defined in the session, but
-- '' once a transaction-local set_config has ended (pooled connections): nullif turns both into
-- NULL instead of failing on ''::uuid.
-- No SET search_path, on purpose: PostgreSQL inlines a plain SQL function into the query, so the
-- comparison can use the workspace_id indexes. The body only calls pg_catalog, which a temporary
-- object cannot shadow.

CREATE FUNCTION app_workspace_id() RETURNS uuid
LANGUAGE sql STABLE PARALLEL SAFE
AS $$ SELECT nullif(pg_catalog.current_setting('app.workspace_id', true), '')::uuid $$;

CREATE FUNCTION app_user_id() RETURNS uuid
LANGUAGE sql STABLE PARALLEL SAFE
AS $$ SELECT nullif(pg_catalog.current_setting('app.user_id', true), '')::uuid $$;

-- ─── Row-Level Security ────────────────────────────────────────────────────────
-- "user" has none: authentication tables are not workspace data (ADR 0009).

ALTER TABLE workspace ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON workspace
  USING (id = app_workspace_id()) WITH CHECK (id = app_workspace_id());

ALTER TABLE membership ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON membership
  USING (workspace_id = app_workspace_id()) WITH CHECK (workspace_id = app_workspace_id());
-- Before a workspace is chosen, the membership guard looks up the workspaces of the user.
CREATE POLICY own_memberships ON membership FOR SELECT
  USING (user_id = app_user_id());

ALTER TABLE account ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON account
  USING (workspace_id = app_workspace_id()) WITH CHECK (workspace_id = app_workspace_id());

ALTER TABLE category ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON category
  USING (workspace_id = app_workspace_id()) WITH CHECK (workspace_id = app_workspace_id());

ALTER TABLE operation ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON operation
  USING (workspace_id = app_workspace_id()) WITH CHECK (workspace_id = app_workspace_id());

ALTER TABLE entry ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON entry
  USING (workspace_id = app_workspace_id()) WITH CHECK (workspace_id = app_workspace_id());

ALTER TABLE line ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON line
  USING (workspace_id = app_workspace_id()) WITH CHECK (workspace_id = app_workspace_id());

ALTER TABLE checkpoint ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON checkpoint
  USING (workspace_id = app_workspace_id()) WITH CHECK (workspace_id = app_workspace_id());

ALTER TABLE audit_event ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON audit_event
  USING (workspace_id = app_workspace_id()) WITH CHECK (workspace_id = app_workspace_id());

ALTER TABLE idempotency_key ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON idempotency_key
  USING (workspace_id = app_workspace_id()) WITH CHECK (workspace_id = app_workspace_id());

-- ─── Privileges of app_runtime ─────────────────────────────────────────────────

-- Only the application roles use the schema (by default PUBLIC has USAGE on it).
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO app_runtime;

-- Tables listed one by one: ON ALL TABLES would include _prisma_migrations, and the application
-- could then rewrite the migration history. No TRUNCATE, REFERENCES or TRIGGER.
GRANT SELECT, INSERT, UPDATE, DELETE
  ON "user", workspace, membership, account, category, operation, entry, line, checkpoint,
     idempotency_key
  TO app_runtime;
-- Append-only audit log: the GDPR purge deletes it through the workspace cascade.
GRANT SELECT, INSERT ON audit_event TO app_runtime;

-- Future tables created by the migrator get the same DML privileges (ADR 0010). A table that
-- needs fewer must revoke them in its own migration.
ALTER DEFAULT PRIVILEGES FOR ROLE app_migrator IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO app_runtime;

-- Functions: nobody but their owner may call them, unless granted. Trigger functions need no
-- grant; ledger_check_operation calls ledger_assert_operation with the rights of the user.
-- Revoking a default from PUBLIC only works globally, not IN SCHEMA.
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE app_migrator REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_workspace_id(), app_user_id(), ledger_assert_operation(uuid)
  TO app_runtime;

COMMIT;
