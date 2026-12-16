import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { RequestContext } from '../application/request-context.js';
import { RequestLogger } from './request-logger.js';

const REQUEST_ID = '0193c4f2-7a1e-7c3d-9f00-2b8e5a6d4c10';

describe('RequestLogger', () => {
  const context = new RequestContext();
  let written: string[];

  beforeEach(() => {
    written = [];
    vi.spyOn(process.stdout, 'write').mockImplementation((chunk) => {
      written.push(String(chunk));
      return true;
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('adds the identifier of the current request to every line', () => {
    const logger = new RequestLogger(context, { colors: false });

    context.run({ requestId: REQUEST_ID }, () => {
      logger.log('Something happened', 'Ledger');
    });

    expect(written.join('')).toContain(`[Ledger] [${REQUEST_ID}] Something happened`);
  });

  it('also adds it to lines without a context name', () => {
    const logger = new RequestLogger(context, { colors: false });

    context.run({ requestId: REQUEST_ID }, () => {
      logger.log('Something happened');
    });

    expect(written.join('')).toContain(`[${REQUEST_ID}] Something happened`);
  });

  it('writes no identifier outside of a request', () => {
    const logger = new RequestLogger(context, { colors: false });

    logger.log('Started', 'Bootstrap');

    expect(written.join('')).toContain('[Bootstrap] Started');
    expect(written.join('')).not.toMatch(/\[[0-9a-f]{8}-/);
  });

  it('keeps the identifier readable when colours are on', () => {
    const logger = new RequestLogger(context, { colors: true });

    context.run({ requestId: REQUEST_ID }, () => {
      logger.log('Something happened', 'Ledger');
    });

    expect(written.join('')).toContain(REQUEST_ID);
  });

  it('adds it as a field of JSON lines', () => {
    const logger = new RequestLogger(context, { json: true });

    context.run({ requestId: REQUEST_ID }, () => {
      logger.log('Something happened', 'Ledger');
    });
    logger.log('Started', 'Bootstrap');

    const [inside, outside] = written.map((line) => JSON.parse(line) as Record<string, unknown>);
    expect(inside).toMatchObject({ context: 'Ledger', requestId: REQUEST_ID });
    expect(outside).not.toHaveProperty('requestId');
  });
});
