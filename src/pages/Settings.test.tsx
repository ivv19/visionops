// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, expect, it, vi } from 'vitest';
import { Settings } from './Settings';

const session = {
  user: { id: 'viewer', name: '只读成员', role: 'viewer', tenantId: 'workspace' },
  csrfToken: '',
  demo: false,
};
const audits = Array.from({ length: 25 }, (_, index) => ({
  id: `audit-${index + 1}`,
  action: `操作 ${index + 1}`,
  actor: '管理员',
  createdAt: '2026-10-18T13:00:00Z',
  note: `操作详情 ${index + 1}`,
}));
function mount(provider = 'rules') {
  const fetcher = vi.fn(
    async (path: string) =>
      new Response(
        JSON.stringify(
          path === '/api/settings'
            ? {
                demo: false,
                storageBackend: 'local',
                queueBackend: 'database',
                modelAvailable: true,
                agentProvider: provider,
                limits: { uploadMb: 20, maxQueuedJobs: 100 },
              }
            : path === '/api/audit'
              ? { items: audits }
              : { usedBytes: 0, reservedBytes: 0, quotaBytes: 1024 ** 3, inventoryComplete: true },
        ),
        { status: 200 },
      ),
  );
  vi.stubGlobal('fetch', fetcher);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  render(
    <QueryClientProvider client={client}>
      <Settings session={session} />
    </QueryClientProvider>,
  );
  return fetcher;
}
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('paginates recent audit records locally in groups of ten with visible range and boundaries', async () => {
  const fetcher = mount();
  await screen.findByText('显示 1–10 / 最近 25 条');
  const table = screen.getByRole('table');
  expect(within(table).getAllByRole('row')).toHaveLength(11);
  expect(screen.queryByText('操作 11')).toBeNull();
  expect((screen.getByRole('button', { name: '审计上一页' }) as HTMLButtonElement).disabled).toBe(
    true,
  );
  fireEvent.click(screen.getByRole('button', { name: '审计下一页' }));
  await screen.findByText('显示 11–20 / 最近 25 条');
  expect(screen.getByText('操作 11')).toBeTruthy();
  expect(screen.queryByText('操作 1')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '审计下一页' }));
  await screen.findByText('显示 21–25 / 最近 25 条');
  expect(within(table).getAllByRole('row')).toHaveLength(6);
  expect((screen.getByRole('button', { name: '审计下一页' }) as HTMLButtonElement).disabled).toBe(
    true,
  );
  fireEvent.click(screen.getByRole('button', { name: '审计上一页' }));
  await screen.findByText('显示 11–20 / 最近 25 条');
  await waitFor(() =>
    expect(fetcher.mock.calls.filter(([path]) => path === '/api/audit')).toHaveLength(1),
  );
});

it.each([
  ['rules', '规则推理 · 无外部模型'],
  ['deepseek', 'DeepSeek · 大模型推理'],
  ['openai', 'OpenAI · 大模型推理'],
])('shows localized provider %s', async (provider, expected) => {
  mount(provider);
  expect(await screen.findByText(expected)).toBeTruthy();
});
