import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { problemResponse } from '../../test/problem-response';
import { renderWithProviders } from '../../test/render-with-providers';
import { HealthStatus } from './health-status';

describe('HealthStatus', () => {
  it('shows a pending message, then confirms the API is up', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(Response.json({ status: 'ok' }, { status: 200 }));

    renderWithProviders(<HealthStatus />);

    expect(screen.getByText('Checking the API…')).toBeDefined();
    expect(await screen.findByText('The API is up and running.')).toBeDefined();
    // Relative URL (same origin, ADR 0013) and a cancellation signal from TanStack Query.
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe('/api/health');
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  // The kinds of failures are those of apiFetch (api-fetch.spec.ts): here, that one is shown.
  it('shows what the API says when it fails', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(problemResponse(500, 'INTERNAL_ERROR'));

    renderWithProviders(<HealthStatus />);

    expect((await screen.findByRole('alert')).textContent).toBe(
      'An unexpected error occurred. Please try again later.',
    );
  });

  it('shows an alert when the API answers 200 with an unexpected body (ADR 0018)', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ status: 'degraded' }));

    renderWithProviders(<HealthStatus />);

    expect((await screen.findByRole('alert')).textContent).toBe(
      'The service sent an unexpected answer. Reload the page, then try again.',
    );
  });

  it('shows an alert when the network fails', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));

    renderWithProviders(<HealthStatus />);

    expect((await screen.findByRole('alert')).textContent).toBe(
      'The service cannot be reached. Check your connection, then try again.',
    );
  });
});
