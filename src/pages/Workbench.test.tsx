// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, expect, it, vi } from 'vitest';
import { Workbench } from './Workbench';
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
it('does not expose another incident for review while an explicit result is loading', () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockImplementation(() => new Promise<Response>(() => {})),
  );
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  client.setQueryData(['/incidents?status=all'], {
    items: [{ id: 'demo-incident', status: 'pending', title: '人员进入限制区域', occurredAt: '2026-11-22T03:00:00Z' }],
  });
  render(
    <QueryClientProvider client={client}>
      <Workbench
        siteId=""
        setSiteId={vi.fn()}
        sites={[]}
        selectedId="uploaded-result"
        select={vi.fn()}
        newTask={vi.fn()}
        allEvents={vi.fn()}
        canReview
      />
    </QueryClientProvider>,
  );
  expect(screen.getByText('正在加载选中的事件…')).toBeTruthy();
  expect(screen.queryByRole('button', { name: '确认事件' })).toBeNull();
  expect(screen.queryByRole('region', { name: '现场证据' })).toBeNull();
});
