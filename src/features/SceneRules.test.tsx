// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SceneRuleEditor } from './SceneRuleEditor';
import { SceneRuleEvaluation } from './SceneRuleEvaluation';
import type { SceneRule } from './sceneRuleTypes';
const rule: SceneRule = {
  id: 'rule-1',
  siteId: 'site-1',
  name: '装卸区域人员复核',
  sourceId: 'east-manual',
  enabled: true,
  classes: ['person'],
  minConfidence: 0.5,
  roi: [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
  ],
  anchor: 'bottom_center',
  minSamples: 1,
  minPresenceSeconds: 0,
  maxGapSeconds: 5,
  cooldownSeconds: 300,
  version: 3,
  createdAt: '2026-10-18T10:00:00Z',
  updatedAt: '2026-10-18T10:00:00Z',
};
const sites = [{ id: 'site-1', name: '仓库' }];
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
function mount(element: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  render(<QueryClientProvider client={client}>{element}</QueryClientProvider>);
}

it('saves actual normalized ROI and explicit rule settings without an invented trigger', async () => {
  const onSaved = vi.fn(async () => {});
  const fetcher = vi.fn(async () => json({ ...rule, version: 1 }, 201));
  vi.stubGlobal('fetch', fetcher);
  mount(
    <SceneRuleEditor
      sites={sites}
      incidents={[]}
      initialSite="site-1"
      onClose={() => {}}
      onSaved={onSaved}
      onConflict={async () => {}}
    />,
  );
  fireEvent.change(screen.getByLabelText('规则名称'), { target: { value: '仓库边界复核' } });
  fireEvent.change(screen.getByLabelText('人工来源标签'), {
    target: { value: 'warehouse-manual' },
  });
  fireEvent.change(screen.getByLabelText('顶点 1 x'), { target: { value: '.1' } });
  fireEvent.click(screen.getByRole('button', { name: '创建规则' }));
  await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
  const [path, options] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
  expect(path).toBe('/api/scene-rules');
  const payload = JSON.parse(options.body as string);
  expect(payload.roi[0]).toEqual([0.1, 0]);
  expect(payload).toMatchObject({
    siteId: 'site-1',
    sourceId: 'warehouse-manual',
    classes: ['person'],
    minSamples: 1,
    minPresenceSeconds: 0,
  });
  expect(payload).not.toHaveProperty('version');
});

it('submits the version being edited and exposes conflict without reporting saved', async () => {
  const onSaved = vi.fn(async () => {}),
    conflict = vi.fn(async () => {});
  const fetcher = vi.fn(async () => json({ detail: '规则已更新' }, 409));
  vi.stubGlobal('fetch', fetcher);
  mount(
    <SceneRuleEditor
      rule={rule}
      sites={sites}
      incidents={[]}
      initialSite="site-1"
      onClose={() => {}}
      onSaved={onSaved}
      onConflict={conflict}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: '保存新版本' }));
  await waitFor(() => expect(conflict).toHaveBeenCalledWith('规则已更新'));
  expect(onSaved).not.toHaveBeenCalled();
  const [, options] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
  expect(JSON.parse(options.body as string).version).toBe(3);
  expect(JSON.parse(options.body as string)).not.toHaveProperty('id');
});

it('only evaluates real detection samples with explicit timezone-aware sampled time', async () => {
  const fetcher = vi.fn(async (path: string, options: RequestInit = {}) => {
    if (options.method === 'POST')
      return json({
        items: [
          {
            id: 'result',
            ruleVersion: 3,
            incidentId: 'real',
            incidentVersion: 2,
            sourceId: 'east-manual',
            capturedAt: '2026-10-18T10:00:00Z',
            state: 'candidate',
            matchedCount: 1,
            consecutiveSamples: 1,
            observedPresenceSeconds: 0,
            summary: '匹配当前规则，须人工复核',
            requiresReview: true,
          },
        ],
      });
    if (path.startsWith('/api/incidents'))
      return json({
        items: [
          { id: 'demo', title: '演示样本', kind: 'detection', sourceType: 'demo' },
          { id: 'quality', title: '画质样本', kind: 'quality', sourceType: 'inference' },
          {
            id: 'real',
            title: '真实检测样本',
            kind: 'detection',
            sourceType: 'inference',
            version: 2,
            occurredAt: '2026-10-18T10:00:00Z',
          },
        ],
      });
    return json({ items: [] });
  });
  vi.stubGlobal('fetch', fetcher);
  mount(
    <SceneRuleEvaluation rule={rule} canWrite onClose={() => {}} onConflict={async () => {}} />,
  );
  await screen.findByText('真实检测样本');
  expect(screen.queryByText('演示样本')).toBeNull();
  expect(screen.queryByText('画质样本')).toBeNull();
  fireEvent.click(screen.getByRole('checkbox'));
  expect((screen.getByRole('button', { name: '评估选中样本' }) as HTMLButtonElement).disabled).toBe(
    true,
  );
  fireEvent.change(screen.getByLabelText('真实检测样本 采样时间'), {
    target: { value: '2026-10-18T10:00:00' },
  });
  fireEvent.click(screen.getByRole('button', { name: '评估选中样本' }));
  await screen.findByText('待人工复核候选');
  const call = fetcher.mock.calls.find(([, options]) => options?.method === 'POST')!;
  expect(JSON.parse(call[1]!.body as string)).toEqual({
    ruleVersion: 3,
    sourceId: 'east-manual',
    samples: [
      {
        incidentId: 'real',
        incidentVersion: 2,
        capturedAt: new Date('2026-10-18T10:00:00').toISOString(),
      },
    ],
  });
  expect(screen.queryByText('已确认入侵')).toBeNull();
});

it('makes viewer evidence access read-only', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string) =>
      json({
        items: path.startsWith('/api/incidents')
          ? [
              {
                id: 'real',
                title: '真实样本',
                kind: 'detection',
                sourceType: 'inference',
                version: 1,
                occurredAt: '2026-10-18T10:00:00Z',
              },
            ]
          : [],
      }),
    ),
  );
  mount(
    <SceneRuleEvaluation
      rule={rule}
      canWrite={false}
      onClose={() => {}}
      onConflict={async () => {}}
    />,
  );
  await screen.findByText('真实样本');
  expect((screen.getByRole('checkbox') as HTMLInputElement).disabled).toBe(true);
  expect((screen.getByRole('button', { name: '评估选中样本' }) as HTMLButtonElement).disabled).toBe(
    true,
  );
});
