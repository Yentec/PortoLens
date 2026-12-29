import { Logger } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import {
  type AccountResponse,
  accountResponseSchema,
  accountsResponseSchema,
  type CreateAccountRequest,
} from '@portolens/contracts';
import type { Response } from 'supertest';
import { v4 as uuidv4, v7 as uuidv7 } from 'uuid';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { AuditLog } from '../../src/modules/platform/application/audit-log.js';
import { Clock } from '../../src/modules/platform/application/clock.js';
import { expectProblem } from '../support/expect-problem.js';
import { fromWebApp } from '../support/from-web-app.js';
import { startTestApp } from '../support/test-app.js';
import { testConfig } from '../support/test-config.js';
import { signInNewOwner, type WorkspaceOwner } from './support/signed-in-user.js';
import { useTestDatabase } from './support/test-database.js';
import { waitForLocks } from './support/wait-for-locks.js';

const eur = (amount: string) => ({ amount, currency: 'EUR' });

describe('accounts (ADR 0041)', () => {
  const database = useTestDatabase();
  let app: NestExpressApplication;

  beforeAll(async () => {
    app = await startTestApp(testConfig({ DATABASE_URL: database.runtimeUrl }));
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await app.close();
  });

  const newOwner = (timezone?: string) => signInNewOwner(app, database, timezone);

  const setClock = (instant: string) =>
    vi.spyOn(app.get(Clock), 'now').mockImplementation(() => new Date(instant));

  const urlOf = ({ workspaceId }: WorkspaceOwner) => `/api/v1/workspaces/${workspaceId}/accounts`;

  const send = (owner: WorkspaceOwner, body: object, key: string = uuidv4()) =>
    fromWebApp(app)
      .post(urlOf(owner))
      .set('Cookie', owner.cookie)
      .set('Idempotency-Key', `"${key}"`)
      .send(body);

  const accountWith = (change: Partial<CreateAccountRequest> = {}): CreateAccountRequest => ({
    name: 'Checking',
    kind: 'CHECKING',
    opening: { date: '2026-09-01', balance: '1000' },
    ...change,
  });

  const accountOf = (response: Response): AccountResponse =>
    accountResponseSchema.strict().parse(response.body);

  const create = async (owner: WorkspaceOwner, change?: Partial<CreateAccountRequest>) =>
    accountOf(await send(owner, accountWith(change)));

  const list = (owner: WorkspaceOwner) =>
    fromWebApp(app).get(urlOf(owner)).set('Cookie', owner.cookie);

  const accountsOf = async (owner: WorkspaceOwner) =>
    accountsResponseSchema.strict().parse((await list(owner)).body).items;

  /** Writes an adjustment, the simplest operation: one entry, no line. */
  async function adjust(
    owner: WorkspaceOwner,
    { id, kind }: AccountResponse,
    entry: { readonly date: string; readonly amount: string; readonly isVoided?: boolean },
  ): Promise<void> {
    const operationId = uuidv7();
    await database.asRuntime(owner, async (client) => {
      await client.query(
        `INSERT INTO operation
           (id, workspace_id, type, created_by, updated_by, updated_at, voided_at, voided_by)
         VALUES ($1, $2, 'ADJUSTMENT', $3, $3, now(),
                 CASE WHEN $4 THEN now() END, CASE WHEN $4 THEN $3::uuid END)`,
        [operationId, owner.workspaceId, owner.id, entry.isVoided === true],
      );
      await client.query(
        `INSERT INTO entry
           (id, workspace_id, operation_id, operation_type, account_id, account_kind, date, amount)
         VALUES ($1, $2, $3, 'ADJUSTMENT', $4, $5, $6, $7)`,
        [uuidv7(), owner.workspaceId, operationId, id, kind, entry.date, entry.amount],
      );
    });
  }

  describe('creation', () => {
    it('answers the account, whose balance is the one of its opening', async () => {
      const owner = await newOwner();

      const response = await send(owner, accountWith({ name: ' Joint account ' }));

      expect(response.status).toBe(201);
      expect(response.headers).toHaveProperty('etag', '"1"');
      const account = accountOf(response);
      expect(account).toEqual({
        id: account.id,
        name: 'Joint account',
        kind: 'CHECKING',
        opening: { date: '2026-09-01', balance: eur('1000.00') },
        balance: eur('1000.00'),
        archivedAt: null,
        version: 1,
      });
      expect(await accountsOf(owner)).toEqual([account]);
    });

    it.each([
      ['CHECKING', '-250.75', '-250.75'],
      ['SAVINGS', '0', '0.00'],
      ['INVESTMENT', '-1200.5', '-1200.50'],
      ['SAVINGS', '999999999999.99', '999999999999.99'],
    ] as const)('opens a %s account at %s', async (kind, balance, amount) => {
      const owner = await newOwner();

      const account = await create(owner, { kind, opening: { date: '2026-09-01', balance } });

      expect(account).toMatchObject({
        kind,
        opening: { balance: eur(amount) },
        balance: eur(amount),
      });
    });

    it('A2: writes one opening, dated the day when the tracking starts', async () => {
      const owner = await newOwner();
      const { id } = await create(owner);

      const { rows } = await database.asRuntime(owner, (client) =>
        client.query(
          `SELECT account.tracking_start_date = entry.date AS "sameDate", entry.operation_type,
                  account.currency, operation.created_by, operation.voided_at
             FROM account
             JOIN entry ON entry.account_id = account.id
             JOIN operation ON operation.id = entry.operation_id
            WHERE account.id = $1`,
          [id],
        ),
      );

      expect(rows).toEqual([
        {
          sameDate: true,
          operation_type: 'OPENING',
          currency: 'EUR',
          created_by: owner.id,
          voided_at: null,
        },
      ]);
    });

    it('leaves one audit event, with the account and its opening', async () => {
      const owner = await newOwner();

      const response = await send(owner, accountWith());

      const { balance, ...account } = accountOf(response);
      expect(balance).toEqual(eur('1000.00'));
      const { rows } = await database.asRuntime(owner, (client) =>
        client.query(
          `SELECT actor_user_id, action, entity_type, before, after, request_id
             FROM audit_event WHERE entity_id = $1`,
          [account.id],
        ),
      );
      expect(rows).toEqual([
        {
          actor_user_id: owner.id,
          action: 'account.created',
          entity_type: 'account',
          before: null,
          // Without the balance, which is computed.
          after: account,
          request_id: response.headers['x-request-id'],
        },
      ]);
    });

    it('saves the account, its opening and its event together, or nothing', async () => {
      const owner = await newOwner();
      const failure = vi.spyOn(app.get(AuditLog), 'record');
      failure.mockRejectedValueOnce(new Error('No event today.'));
      const errors = vi.spyOn(Logger.prototype, 'error').mockReturnValue(undefined);

      expectProblem(await send(owner, accountWith()), 500, 'INTERNAL_ERROR');

      expect(await accountsOf(owner)).toEqual([]);
      // The failure above, and nothing else.
      expect(errors).toHaveBeenCalledOnce();
    });

    it('creates nothing more when it is sent again, and gives the same answer', async () => {
      const owner = await newOwner();
      const key = uuidv4();
      const first = await send(owner, accountWith(), key);

      const second = await send(owner, accountWith(), key);

      expect(second.status).toBe(201);
      expect(second.body).toEqual(first.body);
      expect(await accountsOf(owner)).toHaveLength(1);
    });

    it('refuses what the contract refuses, and names each field', async () => {
      const owner = await newOwner();
      const opening = { date: '0202-09-01', balance: '12.345' };

      const response = await send(owner, accountWith({ opening }));

      expectProblem(response, 400, 'VALIDATION_FAILED');
      expect(response.body).toMatchObject({
        errors: [{ path: ['opening', 'date'] }, { path: ['opening', 'balance'] }],
      });
    });
  });

  describe('opening date', () => {
    it.each([
      // Paris is one hour ahead of UTC in winter, two in summer. Summer time starts on March 29.
      ['Europe/Paris', '2026-12-31T22:59:59Z', '2026-12-31', '2027-01-01'],
      ['Europe/Paris', '2026-12-31T23:00:00Z', '2027-01-01', '2027-01-02'],
      ['Europe/Paris', '2026-03-28T23:00:00Z', '2026-03-29', '2026-03-30'],
      ['Europe/Paris', '2026-03-29T21:59:59Z', '2026-03-29', '2026-03-30'],
      ['Europe/Paris', '2026-03-29T22:00:00Z', '2026-03-30', '2026-03-31'],
      ['America/New_York', '2027-01-01T04:59:59Z', '2026-12-31', '2027-01-01'],
    ])('O6: in %s, at %s, may be %s but not %s', async (timezone, instant, today, tomorrow) => {
      const owner = await newOwner(timezone);
      setClock(instant);
      const openedOn = (date: string) => accountWith({ opening: { date, balance: '10' } });

      expectProblem(await send(owner, openedOn(tomorrow)), 422, 'DATE_IN_FUTURE');
      expect(await accountsOf(owner)).toEqual([]);

      expect(accountOf(await send(owner, openedOn(today)))).toMatchObject({
        opening: { date: today },
        balance: eur('10.00'),
      });
    });
  });

  describe('balance', () => {
    it('adds up the entries exactly, without the ones of voided operations', async () => {
      const owner = await newOwner();
      const checking = await create(owner, { opening: { date: '2026-09-01', balance: '0.10' } });
      const savings = await create(owner, { name: 'Savings', kind: 'SAVINGS' });
      await adjust(owner, checking, { date: '2026-10-01', amount: '0.20' });
      await adjust(owner, checking, { date: '2026-10-02', amount: '-1000.01' });
      await adjust(owner, checking, { date: '2026-10-03', amount: '500', isVoided: true });

      // One balance each: the entries of an account do not reach the other one.
      expect(await accountsOf(owner)).toEqual([{ ...checking, balance: eur('-999.71') }, savings]);
    });

    it('counts an entry from its day on, in the time zone of the workspace', async () => {
      const owner = await newOwner();
      const account = await create(owner);
      await adjust(owner, account, { date: '2026-11-15', amount: '50' });

      setClock('2026-11-14T22:59:59Z');
      expect(await accountsOf(owner)).toMatchObject([{ balance: eur('1000.00') }]);

      setClock('2026-11-14T23:00:00Z');
      expect(await accountsOf(owner)).toMatchObject([{ balance: eur('1050.00') }]);
    });

    it('goes beyond the largest amount of a request', async () => {
      const owner = await newOwner();
      const account = await create(owner, {
        opening: { date: '2026-09-01', balance: '999999999999.99' },
      });
      await adjust(owner, account, { date: '2026-10-01', amount: '999999999999.99' });

      expect(await accountsOf(owner)).toMatchObject([{ balance: eur('1999999999999.98') }]);
    });
  });

  describe('list', () => {
    it('gives every account in the order of the names, archived ones included', async () => {
      const owner = await newOwner();
      expect(await accountsOf(owner)).toEqual([]);
      for (const name of ['Livret', 'épargne', 'Compte joint']) {
        await create(owner, { name });
      }
      await archive(owner, 'Livret');

      const response = await list(owner);

      expect(response.headers).not.toHaveProperty('etag');
      expect(accountsResponseSchema.parse(response.body).items).toMatchObject([
        { name: 'Compte joint', archivedAt: null },
        { name: 'épargne', archivedAt: null },
        { name: 'Livret', archivedAt: '2026-12-01T08:00:00.000Z' },
      ]);
    });

    it('fails rather than hide an account that has no opening', async () => {
      const owner = await newOwner();
      await insertAccount(owner, 'Broken');
      const errors = vi.spyOn(Logger.prototype, 'error').mockReturnValue(undefined);

      expectProblem(await list(owner), 500, 'INTERNAL_ERROR');

      expect(errors).toHaveBeenCalledOnce();
    });
  });

  describe('name', () => {
    it('K1: refuses the name of another account, and tells when it is archived', async () => {
      const owner = await newOwner();
      await create(owner, { name: 'Épargne' });
      await create(owner, { name: 'Old account' });
      await archive(owner, 'Old account');

      const taken = await send(owner, accountWith({ name: 'ÉPARGNE', kind: 'SAVINGS' }));
      const takenByArchived = await send(owner, accountWith({ name: 'old account' }));

      expectProblem(taken, 409, 'ACCOUNT_NAME_TAKEN');
      expectProblem(takenByArchived, 409, 'ARCHIVED_ACCOUNT_NAME_TAKEN');
      expect(await accountsOf(owner)).toHaveLength(2);
    });

    it('K1: refuses a name that a simultaneous request is taking', async () => {
      const owner = await newOwner();

      const pending = await database.asRuntime(owner, async (client) => {
        await client.query(INSERT_ACCOUNT, [uuidv7(), owner.workspaceId, 'Checking']);
        // Not visible yet: the request finds the name free, then waits for this transaction.
        const sent = send(owner, accountWith({ name: 'checking' })).then((response) => response);
        await waitForLocks(database, 1);
        // In an object: a promise returned as is would be waited for, with the name still held.
        return { sent };
      });

      expectProblem(await pending.sent, 409, 'ACCOUNT_NAME_TAKEN');
    });

    it('may be the one of a category', async () => {
      const owner = await newOwner();

      expect((await create(owner, { name: 'Income' })).name).toBe('Income');
    });
  });

  it('T1: shows and creates the accounts of its workspace only', async () => {
    const [owner, other] = [await newOwner(), await newOwner()];
    const account = await create(owner);
    const intruder = { ...other, workspaceId: owner.workspaceId };

    expectProblem(await list(intruder), 404, 'NOT_FOUND');
    expectProblem(await send(intruder, accountWith({ name: 'Mine' })), 404, 'NOT_FOUND');

    // The same name is free in another workspace.
    expect((await create(other)).id).not.toBe(account.id);
    expect(await accountsOf(owner)).toEqual([account]);
  });

  const INSERT_ACCOUNT = `
    INSERT INTO account (id, workspace_id, name, kind, currency, tracking_start_date, updated_at)
    VALUES ($1, $2, $3, 'CHECKING', 'EUR', '2026-09-01', now())`;

  /** Without its opening: the database allows it, the API never does it. */
  async function insertAccount(owner: WorkspaceOwner, name: string): Promise<void> {
    await database.asRuntime(owner, (client) =>
      client.query(INSERT_ACCOUNT, [uuidv7(), owner.workspaceId, name]),
    );
  }

  async function archive({ workspaceId }: WorkspaceOwner, name: string): Promise<void> {
    await database.asRuntime({ workspaceId }, (client) =>
      client.query(`UPDATE account SET archived_at = '2026-12-01T08:00:00Z' WHERE name = $1`, [
        name,
      ]),
    );
  }
});
