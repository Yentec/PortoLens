import { createMemoryHistory } from '@tanstack/react-router';
import { render } from '@testing-library/react';
import { StrictMode } from 'react';

import { App } from '../app';
import { createApp } from '../create-app';

/** The whole application, as main.tsx starts it, opened at `path`. Prepare its answers with `mockApi`. */
export function renderApp(path: string) {
  const app = createApp(createMemoryHistory({ initialEntries: [path] }));
  render(
    <StrictMode>
      <App {...app} />
    </StrictMode>,
  );
  return { ...app, currentPath: () => app.router.state.location.pathname };
}
