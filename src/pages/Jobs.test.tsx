// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, expect, it, vi } from 'vitest';
import { Jobs } from './Jobs';
import type { Job } from '../types';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const job = (id: string, status: Job['status'] = 'CANCELLED'): Job => ({
  id,
  title: id,
  status,
  version: 1,
  progress: 0,
  stage: '等待执行',
  createdAt: '2026-10-21T12:00:00Z',
  updatedAt: '2026-10-21T12:00:00Z',
  assetId: 'asset',
  incidentId: null,
  error: null,
  mode: 'quality',
});
function mount() {
  let cancelled = false;
  const fetcher = vi.fn(async (path: string, options: RequestInit = {}) => {
    if (options.method === 'POST') {
      cancelled = true;
      return new Response(JSON.stringify(job('old-running', 'CANCEL_REQUESTED')));
    }
    const url = new URL(path, 'http://localhost');
    const active = url.searchParams.get('status') === 'active';
    const older = url.searchParams.has('cursor');
    const items = active
      ? [job('old-running', cancelled ? 'CANCEL_REQUESTED' : 'RUNNING')]
      : older
        ? [job('old-history')]
        : [job('latest-cancelled')];
    return new Response(
      JSON.stringify({
        items,
        total: active ? 1 : 101,
        nextCursor: active || older ? null : 'older-cursor',
      }),
    );
  });
  vi.stubGlobal('fetch', fetcher);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  render(
    <QueryClientProvider client={client}>
      <Jobs newTask={vi.fn()} openIncident={vi.fn()} highlight="" />
    </QueryClientProvider>,
  );
  return fetcher;
}

it('requests active jobs from the server and refreshes parameterized lists after cancellation', async () => {
  const fetcher = mount();
  await screen.findByText('latest-cancelled');
  fireEvent.click(screen.getByRole('button', { name: '进行中' }));
  await screen.findByText('old-running');
  expect(fetcher.mock.calls.some(([path]) => path === '/api/jobs?status=active')).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: '取消任务' }));
  await screen.findByText('等待执行进程停止');
  const write = fetcher.mock.calls.find(([path]) => path.endsWith('/cancel'))!;
  expect(JSON.parse(write[1]!.body as string)).toEqual({ version: 1 });
  expect(screen.queryByRole('button', { name: '取消任务' })).toBeNull();
});

it('navigates history, resets filters to page one and refreshes back to latest', async () => {
  const fetcher = mount();
  await screen.findByText('latest-cancelled');
  expect((screen.getByRole('button', { name: '任务上一页' }) as HTMLButtonElement).disabled).toBe(
    true,
  );
  fireEvent.click(screen.getByRole('button', { name: '任务下一页' }));
  await screen.findByText('old-history');
  expect(screen.getByText('第 2 页 · 本页 1 条 · 共 101 条')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '进行中' }));
  await screen.findByText('old-running');
  expect(fetcher.mock.calls.some(([path]) => path.includes('status=active&cursor'))).toBe(false);
  fireEvent.click(screen.getByRole('button', { name: '全部任务' }));
  await screen.findByText('latest-cancelled');
  await waitFor(() =>
    expect((screen.getByRole('button', { name: '任务下一页' }) as HTMLButtonElement).disabled).toBe(
      false,
    ),
  );
  fireEvent.click(screen.getByRole('button', { name: '任务下一页' }));
  await screen.findByText('old-history');
  await waitFor(() =>
    expect((screen.getByRole('button', { name: '刷新至首页' }) as HTMLButtonElement).disabled).toBe(
      false,
    ),
  );
  fireEvent.click(screen.getByRole('button', { name: '刷新至首页' }));
  await screen.findByText('latest-cancelled');
  expect(screen.getByText('第 1 页 · 本页 1 条 · 共 101 条')).toBeTruthy();
});
