// @vitest-environment jsdom
import { StrictMode } from 'react';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, expect, it, vi } from 'vitest';
import App, { parsePage } from './App';
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.location.hash = '';
});

it.each(['__proto__', 'constructor', 'toString', 'unknown', ''])(
  'rejects invalid page hash %s',
  (value) => {
    window.location.hash = value;
    expect(parsePage()).toBe('workbench');
  },
);

it.each(['workbench', 'incidents', 'jobs', 'assets', 'models', 'knowledge', 'rules', 'settings'])(
  'accepts own page hash %s',
  (value) => {
    window.location.hash = value;
    expect(parsePage()).toBe(value);
  },
);
it('does not create competing demo sessions during React StrictMode bootstrap', async () => {
  const fetcher = vi
    .fn()
    .mockImplementation((path: string) =>
      Promise.resolve(
        new Response(
          JSON.stringify({ detail: path.endsWith('/me') ? 'unauthorized' : 'demo disabled' }),
          { status: path.endsWith('/me') ? 401 : 403 },
        ),
      ),
    );
  vi.stubGlobal('fetch', fetcher);
  const client = new QueryClient();
  render(
    <StrictMode>
      <QueryClientProvider client={client}>
        <App />
      </QueryClientProvider>
    </StrictMode>,
  );
  await waitFor(() =>
    expect(screen.getByRole('heading', { name: '欢迎回到工作空间' })).toBeTruthy(),
  );
  expect(fetcher.mock.calls.filter(([path]) => path === '/api/auth/demo')).toHaveLength(1);
  expect(screen.queryByText('演示数据')).toBeNull();
});
