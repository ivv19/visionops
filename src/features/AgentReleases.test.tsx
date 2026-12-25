// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { AgentReleases } from './AgentReleases';
import { Settings } from '../pages/Settings';
import { setCsrfToken } from '../api';

const metrics = {
  recallAtK: 1,
  mrr: 1,
  ndcgAtK: 1,
  citationValidity: 1,
  refusalAccuracy: 1,
  noEvidenceAccuracy: 1,
  isolationPassRate: 1,
  citationGuardPassRate: 1,
};
const split = { caseCount: 8, answerableCount: 5, metrics, passed: true, failedMetrics: [] };
const candidate = {
  id: 'candidate-1',
  name: '仓库召回候选',
  config: { strategy: 'bm25', topK: 4 },
  configHash: 'a'.repeat(64),
  createdAt: '2026-10-18T10:00:00Z',
  datasetVersion: 'visionops-synthetic-v1',
  evaluation: {
    splits: { train: split, dev: split },
    thresholds: metrics,
    passed: true,
    limitations: '合成工程用例，不能代表业务精度。',
    providerCalls: 0,
  },
};
const baseline = () => ({
  active: {
    releaseId: null as string | null,
    releaseVersion: 0,
    config: { strategy: 'bm25', topK: 4 },
    evaluationStale: false,
  },
  candidates: [candidate],
  actions: [] as {
    id: string;
    action: string;
    candidateId: string;
    version: number;
    reason: string;
    createdAt: string;
    validation: object;
  }[],
});
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });
function mount(element = <AgentReleases />) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  render(<QueryClientProvider client={client}>{element}</QueryClientProvider>);
  return client;
}
function server(state = baseline(), mutation?: (path: string, options: RequestInit) => Response) {
  const fetcher = vi.fn(async (path: string, options: RequestInit = {}) => {
    if (options.method === 'POST') return mutation?.(path, options) ?? json({});
    if (path === '/api/agent/releases?limit=100') return json(state);
    if (path === '/api/agent/evaluations/dataset')
      return json({
        version: 'visionops-synthetic-v1',
        splitCounts: { train: 8, dev: 8, holdout: 8 },
      });
    return json({ items: [] });
  });
  vi.stubGlobal('fetch', fetcher);
  return fetcher;
}
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  setCsrfToken('csrf-test');
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  setCsrfToken('');
});

it('creates a frozen candidate with the selected strategy through the API', async () => {
  const fetcher = server();
  mount();
  await waitFor(() =>
    expect((screen.getByRole('button', { name: '创建候选' }) as HTMLButtonElement).disabled).toBe(
      false,
    ),
  );
  fireEvent.click(screen.getByRole('button', { name: '创建候选' }));
  fireEvent.change(screen.getByLabelText('候选名称'), { target: { value: '测试新候选' } });
  fireEvent.change(screen.getByLabelText('召回策略'), { target: { value: 'hybrid_rrf' } });
  fireEvent.change(screen.getByLabelText('召回数量 top k'), { target: { value: '3' } });
  fireEvent.click(screen.getByRole('button', { name: '评测并保存候选' }));
  await screen.findByText('候选与评测结果已保存，当前生效版本未改变。');
  const call = fetcher.mock.calls.find(([path]) => path === '/api/agent/releases/candidates')!;
  expect(JSON.parse(call[1]!.body as string)).toEqual({
    name: '测试新候选',
    config: { strategy: 'hybrid_rrf', topK: 3 },
  });
  expect(new Headers(call[1]!.headers).get('X-CSRF-Token')).toBe('csrf-test');
});

it('publishes only after an explicit reason and uses the reviewed CAS version', async () => {
  const state = baseline();
  const fetcher = server(state, () => {
    state.active = { ...state.active, releaseId: candidate.id, releaseVersion: 1 };
    return json({ releaseVersion: 1 });
  });
  mount();
  fireEvent.click(await screen.findByRole('button', { name: '审批发布' }));
  expect(
    (screen.getByRole('button', { name: '验证 holdout 并发布' }) as HTMLButtonElement).disabled,
  ).toBe(true);
  fireEvent.change(screen.getByLabelText('审批依据'), {
    target: { value: '已核对评测报告，批准使用此候选配置' },
  });
  fireEvent.click(screen.getByRole('button', { name: '验证 holdout 并发布' }));
  await screen.findByText('配置已通过 holdout 并发布，后续回答将使用新版本。');
  expect(fetcher.mock.calls.filter(([, options]) => options?.method === 'POST')).toHaveLength(1);
  const call = fetcher.mock.calls.find(([path]) => path.endsWith('/publish'))!;
  expect(JSON.parse(call[1]!.body as string).expectedVersion).toBe(0);
  expect(await screen.findByRole('button', { name: '已生效' })).toBeTruthy();
});

it('shows CAS conflict, refreshes the version and never reports success', async () => {
  const state = baseline();
  server(state, () => {
    state.active.releaseVersion = 2;
    return json({ detail: '助手活动版本已变化' }, 409);
  });
  mount();
  fireEvent.click(await screen.findByRole('button', { name: '审批发布' }));
  fireEvent.change(screen.getByLabelText('审批依据'), {
    target: { value: '已核对评测报告，批准使用此候选配置' },
  });
  fireEvent.click(screen.getByRole('button', { name: '验证 holdout 并发布' }));
  expect(await screen.findByRole('alert')).toHaveProperty(
    'textContent',
    expect.stringContaining('已刷新'),
  );
  await screen.findByText('当前生效 · v2');
  expect(screen.queryByText('配置已通过 holdout 并发布，后续回答将使用新版本。')).toBeNull();
});

it('rolls back to built-in config with null candidate and current version', async () => {
  const state = baseline();
  state.active.releaseId = candidate.id;
  state.active.releaseVersion = 3;
  const fetcher = server(state);
  mount();
  await waitFor(() =>
    expect(
      (screen.getByRole('button', { name: '回滚至内置基线' }) as HTMLButtonElement).disabled,
    ).toBe(false),
  );
  fireEvent.click(screen.getByRole('button', { name: '回滚至内置基线' }));
  fireEvent.change(screen.getByLabelText('回滚依据'), {
    target: { value: '核对新版本行为后决定恢复基线' },
  });
  fireEvent.click(screen.getByRole('button', { name: '确认回滚' }));
  await screen.findByText('配置已回滚，操作依据已记录。');
  const call = fetcher.mock.calls.find(([path]) => path.endsWith('/rollback'))!;
  expect(JSON.parse(call[1]!.body as string)).toEqual({
    candidateId: null,
    expectedVersion: 3,
    reason: '核对新版本行为后决定恢复基线',
  });
});

it('retains the approval form and error when holdout fails', async () => {
  server(baseline(), () => json({ detail: { message: '冻结候选未通过 holdout，未发布' } }, 422));
  mount();
  fireEvent.click(await screen.findByRole('button', { name: '审批发布' }));
  fireEvent.change(screen.getByLabelText('审批依据'), {
    target: { value: '已核对评测报告，批准使用此候选配置' },
  });
  fireEvent.click(screen.getByRole('button', { name: '验证 holdout 并发布' }));
  await screen.findByText('冻结候选未通过 holdout，未发布');
  expect(screen.getByLabelText('审批依据')).toHaveProperty(
    'value',
    '已核对评测报告，批准使用此候选配置',
  );
  expect(screen.queryByText('配置已通过 holdout 并发布，后续回答将使用新版本。')).toBeNull();
});

it('shows actual distributed limiter degradation and storage accounting', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string) => {
      if (path.endsWith('/settings'))
        return json({
          demo: false,
          storageBackend: 'local',
          queueBackend: 'database',
          modelAvailable: true,
          agentProvider: 'rules',
          limits: { uploadMb: 20, maxQueuedJobs: 100 },
        });
      if (path.endsWith('/operations/status'))
        return json({
          database: 'postgresql',
          worker: { status: 'ACTIVE', heartbeatAgeSeconds: 2, quarantined: false },
          limits: { mode: 'memory-fallback', distributed: false, degraded: true },
        });
      if (path.endsWith('/storage'))
        return json({
          usedBytes: 2 * 1024 ** 2,
          quotaBytes: 1024 ** 3,
          reservedBytes: 1024 ** 2,
          inventoryComplete: true,
        });
      return json({ items: [] });
    }),
  );
  mount(
    <Settings
      session={{
        user: { id: 'admin', role: 'admin', name: 'Admin', tenantId: 'tenant' },
        csrfToken: '',
        demo: false,
      }}
    />,
  );
  await screen.findByText('已降级至本机内存');
  expect(screen.getByText('未启用')).toBeTruthy();
  expect(screen.getByText('2.0 MB / 1.00 GB')).toBeTruthy();
  expect(screen.getByText('1.0 MB')).toBeTruthy();
});
