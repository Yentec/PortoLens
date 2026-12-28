-- A user owns one workspace at most (ADR 0035). Hand-written: Prisma cannot express a partial index in
-- schema.prisma, and ignores this one when diffing the schema.
--
-- Two simultaneous requests cannot both create one, which a check in the code would allow. Drop this
-- index the day a user may own several workspaces; belonging to the one of someone else stays possible.

BEGIN;

CREATE UNIQUE INDEX membership_one_workspace_per_owner_key ON membership (user_id)
  WHERE role = 'OWNER';

COMMIT;
