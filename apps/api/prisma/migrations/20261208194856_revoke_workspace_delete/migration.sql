-- The application cannot delete a workspace (ADR 0009). Hand-written.
--
-- Deleting a workspace cascades to audit_event, and PostgreSQL runs cascades with the rights of the
-- table owner: app_runtime could erase the append-only log without DELETE on audit_event. Purging a
-- workspace is the job of app_maintenance.

BEGIN;

REVOKE DELETE ON workspace FROM app_runtime;

COMMIT;
