import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { AppProviders } from './app-providers';
import { HealthStatus } from './features/health/health-status';
import { problemResponse } from './test/problem-response';

describe('AppProviders', () => {
  it('reads again only when it may help (ADR 0027)', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(() => Promise.resolve(problemResponse(404, 'NOT_FOUND')));

    render(
      <AppProviders>
        <HealthStatus />
      </AppProviders>,
    );

    // Shown at once: a second attempt would only start one second later.
    expect(await screen.findByRole('alert')).toBeDefined();
    expect(fetchMock).toHaveBeenCalledOnce();
  });
});
