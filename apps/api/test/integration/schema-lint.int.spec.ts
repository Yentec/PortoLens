import { describe, expect, it } from 'vitest';
import { useTestDatabase } from './support/test-database.js';

// Schema lint (ADR 0015): queries on pg_catalog that check the rules every migration must follow
// (ADR 0009, ADR 0010, .claude/rules/database.md). They protect future migrations: a new table
// without Row-Level Security, or a new column in floating point, fails here.
//
// Each test lists the offending objects and expects none, so a failure names them. Exceptions are
// written below on purpose: adding one changes this file, which shows in the review.

/** Tables outside Row-Level Security: authentication (ADR 0009) and Prisma's migration history. */
const TABLES_WITHOUT_RLS = [
  '_prisma_migrations',
  'auth_account',
  'session',
  'user',
  'verification',
];

/** Policies other than tenant_isolation. PostgreSQL ORs permissive policies: each one widens access. */
const OTHER_POLICIES = [
  // Before a workspace is chosen, the membership guard looks up the workspaces of the user.
  'membership.own_memberships: SELECT USING (user_id = app_user_id())',
];

/** Foreign keys with an ON UPDATE action: a refund follows the category of its origin (R2). */
const FOREIGN_KEYS_ON_UPDATE = ['line_workspace_id_refund_of_line_id_category_id_fkey: CASCADE'];

/** Privileges of the application role, table by table. A new table needs a decision here. */
const RUNTIME_PRIVILEGES = {
  _prisma_migrations: '',
  account: 'DELETE, INSERT, SELECT, UPDATE',
  audit_event: 'INSERT, SELECT', // append-only (ADR 0009)
  auth_account: 'INSERT, SELECT, UPDATE', // purged by app_maintenance
  category: 'DELETE, INSERT, SELECT, UPDATE',
  checkpoint: 'DELETE, INSERT, SELECT, UPDATE',
  entry: 'DELETE, INSERT, SELECT, UPDATE',
  idempotency_key: 'DELETE, INSERT, SELECT, UPDATE',
  line: 'DELETE, INSERT, SELECT, UPDATE',
  membership: 'DELETE, INSERT, SELECT, UPDATE',
  operation: 'DELETE, INSERT, SELECT, UPDATE',
  session: 'DELETE, INSERT, SELECT, UPDATE',
  user: 'INSERT, SELECT, UPDATE', // purged by app_maintenance
  verification: 'DELETE, INSERT, SELECT, UPDATE',
  workspace: 'INSERT, SELECT, UPDATE', // purged by app_maintenance
};

/** Columns of the application tables; Prisma owns _prisma_migrations and its column types. */
const APPLICATION_COLUMNS = `
  SELECT c.relname AS table_name, a.attname AS column_name, a.atttypid, a.atthasdef,
         a.attidentity, format_type(a.atttypid, a.atttypmod) AS type
    FROM pg_attribute a
    JOIN pg_class c ON c.oid = a.attrelid
   WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p')
     AND c.relname <> '_prisma_migrations' AND a.attnum > 0 AND NOT a.attisdropped`;

describe('schema lint', () => {
  const database = useTestDatabase();

  async function names(sql: string, parameters: unknown[] = []): Promise<string[]> {
    const { rows } = await database.asRuntime({}, (client) =>
      client.query<{ name: string }>(sql, parameters),
    );
    return rows.map(({ name }) => name);
  }

  describe('Row-Level Security (ADR 0009)', () => {
    it('is enabled and forced on every table but the listed exceptions', async () => {
      const tables = await names(
        `SELECT relname AS name FROM pg_class
          WHERE relnamespace = 'public'::regnamespace AND relkind IN ('r', 'p')
            AND NOT (relrowsecurity AND relforcerowsecurity)
          ORDER BY 1`,
      );

      expect(tables).toEqual(TABLES_WITHOUT_RLS);
    });

    it('gives every table under RLS a tenant_isolation policy on app_workspace_id()', async () => {
      // workspace is the tenant itself: its policy compares its id.
      const tables = await names(
        `SELECT c.relname AS name FROM pg_class c
          WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p')
            AND c.relrowsecurity
            AND NOT EXISTS (
              SELECT FROM pg_policy p
               WHERE p.polrelid = c.oid AND p.polname = 'tenant_isolation'
                 AND p.polcmd = '*' AND p.polpermissive AND p.polroles = '{0}'
                 AND pg_get_expr(p.polqual, p.polrelid) = format('(%s = app_workspace_id())',
                       CASE c.relname WHEN 'workspace' THEN 'id' ELSE 'workspace_id' END)
                 AND pg_get_expr(p.polwithcheck, p.polrelid) = pg_get_expr(p.polqual, p.polrelid))
          ORDER BY 1`,
      );

      expect(tables).toEqual([]);
    });

    it('has no other policy than the listed exceptions', async () => {
      const policies = await names(
        `SELECT format('%s.%s: %s%s USING %s', c.relname, p.polname,
                  CASE p.polcmd WHEN 'r' THEN 'SELECT' WHEN 'a' THEN 'INSERT' WHEN 'w' THEN 'UPDATE'
                                WHEN 'd' THEN 'DELETE' ELSE 'ALL' END,
                  CASE WHEN p.polpermissive THEN '' ELSE ' RESTRICTIVE' END,
                  pg_get_expr(p.polqual, p.polrelid)) AS name
           FROM pg_policy p
           JOIN pg_class c ON c.oid = p.polrelid
          WHERE c.relnamespace = 'public'::regnamespace AND p.polname <> 'tenant_isolation'
          ORDER BY 1`,
      );

      expect(policies).toEqual(OTHER_POLICIES);
    });

    it('is not bypassed by a view: views run with the rights of the caller', async () => {
      // A view runs with the rights of its owner, the table owner, unless security_invoker is set.
      // A materialized view stores the rows of every workspace and has no RLS at all.
      const views = await names(
        `SELECT relname AS name FROM pg_class
          WHERE relnamespace = 'public'::regnamespace
            AND (relkind = 'm' OR (relkind = 'v' AND NOT coalesce(
                   (SELECT bool_or(option ~ '^security_invoker=(true|on|yes|1)$')
                      FROM unnest(reloptions) AS option), false)))
          ORDER BY 1`,
      );

      expect(views).toEqual([]);
    });
  });

  describe('foreign keys (ADR 0009, ADR 0010)', () => {
    it('pair workspace_id on both sides when they reference workspace data', async () => {
      const foreignKeys = await names(
        `WITH foreign_key AS (
           SELECT c.conname, c.confrelid,
                  (SELECT array_agg(a.attname::text ORDER BY k.position)
                     FROM unnest(c.conkey) WITH ORDINALITY AS k(attnum, position)
                     JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.attnum
                  ) AS columns,
                  (SELECT array_agg(a.attname::text ORDER BY k.position)
                     FROM unnest(c.confkey) WITH ORDINALITY AS k(attnum, position)
                     JOIN pg_attribute a ON a.attrelid = c.confrelid AND a.attnum = k.attnum
                  ) AS referenced
             FROM pg_constraint c
            WHERE c.contype = 'f' AND c.connamespace = 'public'::regnamespace)
         SELECT conname AS name FROM foreign_key
          WHERE CASE
                  WHEN confrelid = 'workspace'::regclass THEN columns <> ARRAY['workspace_id']
                  WHEN 'workspace_id' = ANY (referenced) OR EXISTS (
                         SELECT FROM pg_attribute
                          WHERE attrelid = confrelid AND attname = 'workspace_id'
                            AND NOT attisdropped)
                    THEN array_position(columns, 'workspace_id') IS NULL
                      OR array_position(columns, 'workspace_id')
                           IS DISTINCT FROM array_position(referenced, 'workspace_id')
                  ELSE false
                END
          ORDER BY 1`,
      );

      expect(foreignKeys).toEqual([]);
    });

    it('have no ON UPDATE action but the listed exceptions', async () => {
      // Prisma defaults to ON UPDATE CASCADE, which would let an immutable copy follow its source.
      const foreignKeys = await names(
        `SELECT format('%s: %s', conname, CASE confupdtype WHEN 'c' THEN 'CASCADE'
                  WHEN 'r' THEN 'RESTRICT' WHEN 'n' THEN 'SET NULL' ELSE 'SET DEFAULT' END) AS name
           FROM pg_constraint
          WHERE contype = 'f' AND connamespace = 'public'::regnamespace AND confupdtype <> 'a'
          ORDER BY 1`,
      );

      expect(foreignKeys).toEqual(FOREIGN_KEYS_ON_UPDATE);
    });

    it('are NO ACTION or CASCADE on delete, never RESTRICT', async () => {
      // NO ACTION is checked at the end of the statement, so a whole-workspace purge works.
      const foreignKeys = await names(
        `SELECT conname AS name FROM pg_constraint
          WHERE contype = 'f' AND connamespace = 'public'::regnamespace
            AND confdeltype NOT IN ('a', 'c')
          ORDER BY 1`,
      );

      expect(foreignKeys).toEqual([]);
    });
  });

  describe('roles and privileges (ADR 0009, ADR 0010)', () => {
    it('gives app_runtime exactly the listed table privileges', async () => {
      const { rows } = await database.asRuntime({}, (client) =>
        client.query<{ name: string; privileges: string }>(
          `SELECT c.relname AS name,
                  coalesce(string_agg(acl.privilege_type, ', ' ORDER BY acl.privilege_type), '')
                    AS privileges
             FROM pg_class c
             LEFT JOIN LATERAL aclexplode(c.relacl) AS acl
               ON acl.grantee = 'app_runtime'::regrole
            WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p', 'v', 'm', 'S')
            GROUP BY c.relname`,
        ),
      );

      expect(Object.fromEntries(rows.map(({ name, privileges }) => [name, privileges]))).toEqual(
        RUNTIME_PRIVILEGES,
      );
    });

    it('grants nothing to PUBLIC, and no column privileges', async () => {
      const grants = await names(
        `SELECT format('%s %s', c.relname, acl.privilege_type) AS name
           FROM pg_class c, aclexplode(c.relacl) AS acl
          WHERE c.relnamespace = 'public'::regnamespace AND acl.grantee = 0
         UNION ALL
         SELECT format('%s.%s', c.relname, a.attname)
           FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid
          WHERE c.relnamespace = 'public'::regnamespace AND a.attacl IS NOT NULL
         UNION ALL
         SELECT format('schema public %s to %s', acl.privilege_type,
                       coalesce(pg_get_userbyid(nullif(acl.grantee, 0)), 'PUBLIC'))
           FROM pg_namespace n, aclexplode(n.nspacl) AS acl
          WHERE n.nspname = 'public' AND acl.grantee <> n.nspowner
            AND NOT (acl.grantee = 'app_runtime'::regrole AND acl.privilege_type = 'USAGE')
          ORDER BY 1`,
      );

      expect(grants).toEqual([]);
    });

    it('keeps the application roles unprivileged and separate', async () => {
      const { rows } = await database.asRuntime({}, (client) =>
        client.query(
          `SELECT r.rolname, r.rolsuper, r.rolcreatedb, r.rolcreaterole, r.rolreplication, r.rolbypassrls,
                  r.rolcanlogin,
                  EXISTS (SELECT FROM pg_auth_members m WHERE r.oid IN (m.member, m.roleid))
                    AS has_memberships
             FROM pg_roles r WHERE r.rolname LIKE 'app\\_%' ORDER BY 1`,
        ),
      );

      const unprivileged = {
        rolsuper: false,
        rolcreatedb: false,
        rolcreaterole: false,
        rolreplication: false,
        rolbypassrls: false,
        has_memberships: false,
      };
      expect(rows).toEqual([
        // Its jobs come in lot 11: it cannot log in until then.
        { rolname: 'app_maintenance', ...unprivileged, rolcanlogin: false },
        { rolname: 'app_migrator', ...unprivileged, rolcanlogin: true },
        { rolname: 'app_runtime', ...unprivileged, rolcanlogin: true },
      ]);
    });

    it('lets app_migrator own the schema and everything in it, and app_runtime nothing', async () => {
      const objects = await names(
        `WITH object AS (
           SELECT 'schema ' || nspname AS name, nspowner AS owner, nspname = 'public' AS in_public
             FROM pg_namespace
           UNION ALL
           SELECT 'relation ' || relname, relowner, relnamespace = 'public'::regnamespace
             FROM pg_class
           UNION ALL
           SELECT 'function ' || proname, proowner, pronamespace = 'public'::regnamespace
             FROM pg_proc
           UNION ALL
           SELECT 'type ' || typname, typowner, typnamespace = 'public'::regnamespace
             FROM pg_type)
         SELECT format('%s (%s)', name, pg_get_userbyid(owner)) AS name FROM object
          WHERE (in_public AND owner <> 'app_migrator'::regrole)
             OR owner = 'app_runtime'::regrole
          ORDER BY 1`,
      );

      expect(objects).toEqual([]);
    });
  });

  describe('columns (CLAUDE.md, ADR 0010)', () => {
    it('stores numbers in numeric(19,4), never in floating point', async () => {
      const columns = await names(
        `SELECT format('%s.%s %s', table_name, column_name, type) AS name
           FROM (${APPLICATION_COLUMNS}) AS col
          WHERE atttypid IN ('numeric'::regtype, 'real'::regtype, 'double precision'::regtype,
                             'money'::regtype)
            AND type <> 'numeric(19,4)'
          ORDER BY 1`,
      );

      expect(columns).toEqual([]);
    });

    it('stores instants in timestamptz(3), never without a time zone', async () => {
      const columns = await names(
        `SELECT format('%s.%s %s', table_name, column_name, type) AS name
           FROM (${APPLICATION_COLUMNS}) AS col
          WHERE atttypid IN ('timestamp'::regtype, 'timestamptz'::regtype)
            AND type <> 'timestamp(3) with time zone'
          ORDER BY 1`,
      );

      expect(columns).toEqual([]);
    });

    it('lets the application generate the ids: no uuid default, no identity, no sequence', async () => {
      const objects = await names(
        `SELECT format('%s.%s', table_name, column_name) AS name
           FROM (${APPLICATION_COLUMNS}) AS col
          WHERE (atttypid = 'uuid'::regtype AND atthasdef) OR attidentity <> ''
         UNION ALL
         SELECT 'sequence ' || relname FROM pg_class
          WHERE relnamespace = 'public'::regnamespace AND relkind = 'S'
          ORDER BY 1`,
      );

      expect(objects).toEqual([]);
    });
  });

  describe('functions (.claude/rules/database.md)', () => {
    it('pin the search_path of PL/pgSQL functions and never run as their owner', async () => {
      // Otherwise a temporary table could shadow a table they read (pg_temp is searched first).
      const functions = await names(
        `SELECT format('%s: %s', p.proname,
                  CASE WHEN p.prosecdef THEN 'SECURITY DEFINER' ELSE 'no search_path' END) AS name
           FROM pg_proc p
          WHERE p.pronamespace = 'public'::regnamespace
            AND (p.prosecdef OR (p.prolang = (SELECT oid FROM pg_language WHERE lanname = 'plpgsql')
                 AND NOT coalesce((SELECT bool_or(setting LIKE 'search\\_path=%')
                                     FROM unnest(p.proconfig) AS setting), false)))
          ORDER BY 1`,
      );

      expect(functions).toEqual([]);
    });

    it('are not executable by PUBLIC, now or by default', async () => {
      const functions = await names(
        `SELECT p.proname AS name
           FROM pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) AS acl
          WHERE p.pronamespace = 'public'::regnamespace AND acl.grantee = 0
         UNION ALL
         SELECT 'default privileges of app_migrator'
          WHERE NOT EXISTS (
            SELECT FROM pg_default_acl d
             WHERE d.defaclrole = 'app_migrator'::regrole AND d.defaclnamespace = 0
               AND d.defaclobjtype = 'f'
               AND NOT EXISTS (SELECT FROM aclexplode(d.defaclacl) AS acl WHERE acl.grantee = 0))
          ORDER BY 1`,
      );

      expect(functions).toEqual([]);
    });
  });
});
