// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Incident } from '../types';
import { EvidenceViewer } from './EvidenceViewer';
import { AgentPanel } from './AgentPanel';
const incident: Incident = {
  id: 'incident-1',
  title: '人员进入限制区域',
  siteId: 'site-1',
  siteName: '仓库东侧',
  cameraName: '东侧入口',
  kind: 'intrusion',
  status: 'pending',
  version: 3,
  occurredAt: '2026-10-16T12:16:00Z',
  originalUrl: '/demo/warehouse-original.png',
  enhancedUrl: '/demo/warehouse-enhanced.png',
  thumbnailUrl: '/demo/warehouse-original.png',
  sourceType: 'demo',
  mediaType: 'image',
  videoUrl: null,
  durationSeconds: null,
  modelVersion: 'demo',
  boxes: [],
  roi: [],
  evidence: [],
  analysis: {
    summary: '请核对作业时段。',
    mode: 'rules',
    steps: [
      { label: '读取现场证据', status: 'done' },
      { label: '等待人工复核', status: 'pending' },
    ],
  },
};
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const emptyHistory = () => new Response(JSON.stringify({ items: [] }));

describe('incident evidence and review integrity', () => {
  it('shows actual image comparison without inventing a video player or timeline', () => {
    const { container } = render(<EvidenceViewer incident={incident} />);
    expect(container.querySelector('video')).toBeNull();
    expect(screen.getByText('演示图像')).toBeTruthy();
    const slider = screen.getByRole('slider');
    fireEvent.change(slider, { target: { value: '70' } });
    expect(container.querySelector<HTMLElement>('.compare-original')?.style.clipPath).toBe(
      'inset(0 30% 0 0)',
    );
    fireEvent.click(screen.getByRole('button', { name: '原始 RGB' }));
    expect(screen.queryByRole('slider')).toBeNull();
  });
  it('shows a conflict and refreshes data instead of claiming a review was saved', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (path: string) =>
        path.endsWith('/review')
          ? new Response(JSON.stringify({ detail: 'version mismatch' }), {
              status: 409,
            })
          : emptyHistory(),
      ),
    );
    const client = new QueryClient({
      defaultOptions: { mutations: { retry: false } },
    });
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    render(
      <QueryClientProvider client={client}>
        <AgentPanel incident={incident} canReview />
      </QueryClientProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: '确认事件' }));
    fireEvent.click(screen.getByRole('button', { name: '保存结论' }));
    expect((await screen.findByRole('alert')).textContent).toContain('事件状态已变化');
    expect(invalidate).toHaveBeenCalled();
    expect(screen.queryByText('复核结果已保存')).toBeNull();
  });
  it('lets a read-only member see review history without offering submit actions', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => emptyHistory()),
    );
    const client = new QueryClient();
    render(
      <QueryClientProvider client={client}>
        <AgentPanel incident={incident} canReview={false} />
      </QueryClientProvider>,
    );
    expect(screen.queryByRole('button', { name: '确认事件' })).toBeNull();
    expect(screen.queryByRole('button', { name: '标记误报' })).toBeNull();
    expect(screen.queryByRole('button', { name: '需要补证' })).toBeNull();
    expect(screen.getByText('当前账号只能查看复核记录。')).toBeTruthy();
    expect(await screen.findByText('还没有复核记录。')).toBeTruthy();
  });
  it('records the reason and note for a request for more evidence before moving on', async () => {
    let historyItems: Record<string, unknown>[] = [];
    const updated = { ...incident, version: 4 };
    const fetcher = vi.fn(async (path: string, options?: RequestInit) => {
      if (path.endsWith('/review')) {
        const { decision, reason, note } = JSON.parse(String(options?.body));
        historyItems = [
          {
            id: 'review-1',
            decision,
            reason,
            note,
            actor: '试用复核员',
            occurredAt: incident.occurredAt,
          },
        ];
        return new Response(JSON.stringify(updated));
      }
      return new Response(JSON.stringify({ items: historyItems }));
    });
    vi.stubGlobal('fetch', fetcher);
    const client = new QueryClient();
    const onNext = vi.fn();
    render(
      <QueryClientProvider client={client}>
        <AgentPanel incident={incident} canReview onNext={onNext} />
      </QueryClientProvider>,
    );
    await screen.findByText('还没有复核记录。');
    fireEvent.click(screen.getByRole('button', { name: '需要补证' }));
    fireEvent.click(screen.getByRole('button', { name: '记录补证' }));
    expect(screen.getByRole('alert').textContent).toContain('请选一个补证原因');
    expect(fetcher.mock.calls.some(([path]) => path.endsWith('/review'))).toBe(false);
    fireEvent.change(screen.getByLabelText('原因'), {
      target: { value: '缺少现场进出记录' },
    });
    fireEvent.change(screen.getByRole('textbox', { name: '备注（可选）' }), {
      target: { value: ' 核对东门登记 ' },
    });
    fireEvent.click(screen.getByRole('button', { name: '记录补证' }));
    await screen.findByText('核对东门登记');
    const write = fetcher.mock.calls.find(([path]) => path.endsWith('/review'));
    expect(JSON.parse(String(write?.[1]?.body))).toEqual({
      decision: 'needs_evidence',
      reason: '缺少现场进出记录',
      note: '核对东门登记',
      version: 3,
    });
    expect(client.getQueryData(['/incidents/incident-1'])).toEqual(updated);
    expect(screen.getByRole('status').textContent).toContain('已记录补证要求');
    expect(document.activeElement).toBe(screen.getByRole('region', { name: '本事件记录' }));
    fireEvent.click(screen.getByRole('button', { name: '复核下一条' }));
    expect(onNext).toHaveBeenCalledOnce();
  });
  it('does not label RGB-only quality analysis as fusion enhancement', () => {
    render(
      <EvidenceViewer
        incident={{
          ...incident,
          sourceType: 'inference',
          kind: 'quality',
          quality: { fusionApplied: false },
        }}
      />,
    );
    expect(screen.queryByRole('slider')).toBeNull();
    expect(screen.queryByText('融合增强')).toBeNull();
    expect(screen.getByAltText('原始 RGB 现场图像')).toBeTruthy();
  });
  it('shows completed human review from current status while preserving upstream steps', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => emptyHistory()),
    );
    const client = new QueryClient();
    render(
      <QueryClientProvider client={client}>
        <AgentPanel incident={{ ...incident, status: 'confirmed' }} canReview />
      </QueryClientProvider>,
    );
    await screen.findByText('还没有复核记录。');
    fireEvent.click(screen.getByText('证据问答'));
    expect(screen.getByText('人工复核完成')).toBeTruthy();
    expect(screen.getByText('读取现场证据')).toBeTruthy();
    expect(screen.queryByText('等待人工复核')).toBeNull();
    expect(screen.queryByText('等待人工确认')).toBeNull();
  });
});
