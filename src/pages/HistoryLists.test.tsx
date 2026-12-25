// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, expect, it, vi } from 'vitest';
import { Assets } from './Assets';
import { Incidents } from './Incidents';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const timestamp = '2026-10-26T12:00:00Z';
function setup(kind: 'assets' | 'incidents', broken = false) {
  const fetcher = vi.fn(async (path: string) => {
    const url = new URL(path, 'http://localhost');
    if (url.pathname.endsWith('/experiments')) return new Response('{"items":[]}');
    const older = url.searchParams.has('cursor');
    if (broken && older) return new Response('{"detail":"游标已失效"}', { status: 422 });
    const id = older ? 'older' : 'latest';
    const item =
      kind === 'assets'
        ? {
            id,
            name: id,
            size: 12,
            mimeType: 'image/png',
            createdAt: timestamp,
            originalUrl: '/sample.png',
          }
        : {
            id,
            title: id,
            kind: 'quality',
            status: 'pending',
            occurredAt: timestamp,
            siteName: '测试场地',
            sourceType: 'demo',
            thumbnailUrl: '/sample.png',
          };
    return new Response(
      JSON.stringify({ items: [item], total: 101, nextCursor: older ? null : 'older-cursor' }),
    );
  });
  vi.stubGlobal('fetch', fetcher);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  render(
    <QueryClientProvider client={client}>
      {kind === 'assets' ? (
        <Assets newTask={vi.fn()} />
      ) : (
        <Incidents sites={[]} siteId="" setSiteId={vi.fn()} select={vi.fn()} />
      )}
    </QueryClientProvider>,
  );
  return fetcher;
}

it.each([
  ['assets', '素材'],
  ['incidents', '事件'],
] as const)('%s supports forward/backward history navigation', async (kind, label) => {
  setup(kind);
  await screen.findByText('latest');
  fireEvent.click(screen.getByRole('button', { name: label + '下一页' }));
  await screen.findByText('older');
  fireEvent.click(screen.getByRole('button', { name: label + '上一页' }));
  await screen.findByText('latest');
});

it.each([
  ['assets', '素材'],
  ['incidents', '事件'],
] as const)('%s can recover from an expired history cursor', async (kind, label) => {
  const fetcher = setup(kind, true);
  await screen.findByText('latest');
  fireEvent.click(screen.getByRole('button', { name: label + '下一页' }));
  await screen.findByText('游标已失效', {}, { timeout: 4000 });
  fireEvent.click(screen.getByRole('button', { name: '重试' }));
  await screen.findByText('latest');
  expect(fetcher.mock.calls.at(-1)?.[0]).not.toContain('cursor=');
});

it('changing incident status or search clears the previous history cursor', async () => {
  const fetcher = setup('incidents');
  await screen.findByText('latest');
  fireEvent.click(screen.getByRole('button', { name: '事件下一页' }));
  await screen.findByText('older');
  fireEvent.click(screen.getByRole('button', { name: '待复核' }));
  await screen.findByText('latest');
  expect(fetcher.mock.calls.at(-1)?.[0]).toBe('/api/incidents?status=pending');
  await waitFor(() =>
    expect((screen.getByRole('button', { name: '事件下一页' }) as HTMLButtonElement).disabled).toBe(
      false,
    ),
  );
  fireEvent.click(screen.getByRole('button', { name: '事件下一页' }));
  await screen.findByText('older');
  const search = screen.getByLabelText('搜索事件');
  fireEvent.change(search, { target: { value: '深度' } });
  fireEvent.submit(search.closest('form')!);
  await screen.findByText('latest');
  expect(fetcher.mock.calls.at(-1)?.[0]).toBe('/api/incidents?status=pending&q=%E6%B7%B1%E5%BA%A6');
});
