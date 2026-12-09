-- The application cannot delete a user (ADR 0009). Hand-written.
--
-- "user" has no Row-Level Security, and deleting a user cascades to membership with the rights of
-- the table owner: from any request, app_runtime could remove the memberships of any user in every
-- workspace. Purging a user is the job of app_maintenance.

BEGIN;

REVOKE DELETE ON "user" FROM app_runtime;

COMMIT;
