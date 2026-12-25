import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { demoRequest, resetDemo } from './demoBackend';
import type {
  Asset,
  ChatResult,
  Incident,
  Job,
  Knowledge,
  List,
  Session,
} from './types';

const post = <T>(path: string, body: unknown) =>
  demoRequest<T>(path, { method: 'POST', body: JSON.stringify(body) });
const sampleJob = {
  assetId: 'demo-asset',
  siteId: 'demo-site',
  mode: 'quality',
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-11-20T10:00:00Z'));
  resetDemo();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('public browser-only sample workflow', () => {
  it('opens anonymously and filters the three synthetic incidents by the same scopes as the UI', async () => {
    const session = await demoRequest<Session>('/auth/me');
    expect(session).toMatchObject({
      user: { role: 'operator' },
      csrfToken: '',
      demo: true,
    });

    const page = await demoRequest<List<Incident>>(
      '/incidents?status=all&limit=1',
    );
    expect(page.total).toBe(3);
    expect(page.items[0]).toMatchObject({
      id: 'demo-person',
      sourceType: 'demo',
      status: 'pending',
    });
    const next = await demoRequest<List<Incident>>(
      `/incidents?limit=1&cursor=${page.nextCursor}`,
    );
    expect(next.items.map(({ id }) => id)).toEqual(['demo-lights']);
    expect(
      (await demoRequest<List<Incident>>('/incidents?siteId=demo-loading'))
        .items,
    ).toHaveLength(1);
    expect(
      (await demoRequest<List<Incident>>('/incidents?q=深度')).items.map(
        ({ id }) => id,
      ),
    ).toEqual(['demo-depth']);
  });

  it('reviews a sample once, filters the updated result, and resets all changes on request', async () => {
    const original = await demoRequest<Incident>('/incidents/demo-person');
    const review = await post<Incident>('/incidents/demo-person/review', {
      decision: 'confirmed',
      version: original.version,
    });
    expect(review).toMatchObject({
      status: 'confirmed',
      version: original.version + 1,
    });
    const confirmed = await demoRequest<List<Incident>>(
      '/incidents?status=confirmed',
    );
    expect(confirmed.items).toHaveLength(1);
    await expect(
      post('/incidents/demo-person/review', {
        decision: 'dismissed',
        version: original.version,
      }),
    ).rejects.toMatchObject({ status: 409 });

    resetDemo();
    const reset = await demoRequest<Incident>('/incidents/demo-person');
    expect(reset).toMatchObject({
      status: 'pending',
      version: original.version,
    });
  });

  it('replays the prerecorded job states and links only to the synthetic results', async () => {
    const job = await post<Job>('/jobs', {
      ...sampleJob,
      title: 'visitor string',
    });
    expect(job).toMatchObject({
      status: 'QUEUED',
      progress: 0,
      incidentId: null,
    });
    expect(job.title).not.toContain('visitor string');
    vi.advanceTimersByTime(1_000);
    expect(await demoRequest<Job>(`/jobs/${job.id}`)).toMatchObject({
      status: 'RUNNING',
      progress: 32,
    });
    vi.advanceTimersByTime(2_500);
    const complete = await demoRequest<Job>(`/jobs/${job.id}`);
    expect(complete).toMatchObject({
      status: 'SUCCEEDED',
      progress: 100,
      incidentId: expect.stringMatching(/^demo-result-/),
    });
    expect(
      (await demoRequest<Incident>(`/incidents/${complete.incidentId}`))
        .sourceType,
    ).toBe('demo');
  });

  it('creates independent pending results from the selected site and reuses its actual media', async () => {
    const original = await demoRequest<Incident>('/incidents/demo-lights');
    await post<Incident>('/incidents/demo-lights/review', {
      decision: 'dismissed',
      version: original.version,
    });
    await expect(
      post('/jobs', { ...sampleJob, sourceIncidentId: original.id }),
    ).rejects.toMatchObject({ status: 422 });
    const loadingRequest = {
      ...sampleJob,
      sourceIncidentId: original.id,
      siteId: original.siteId,
    };
    const one = await post<Job>('/jobs', loadingRequest);
    const two = await post<Job>('/jobs', { sourceIncidentId: original.id });
    expect(one.title).toContain(original.siteName);
    const assets = await demoRequest<List<Asset>>('/assets');
    expect(assets.items.find(({ id }) => id === one.assetId)).toMatchObject({
      originalUrl: original.originalUrl,
    });
    vi.advanceTimersByTime(3_400);
    const pending = await demoRequest<List<Incident>>(
      '/incidents?siteId=demo-loading&status=pending',
    );
    const [completedOne, completedTwo] = await Promise.all(
      [one, two].map(({ id }) => demoRequest<Job>(`/jobs/${id}`)),
    );
    expect(new Set(pending.items.map(({ id }) => id))).toEqual(
      new Set([completedOne.incidentId, completedTwo.incidentId]),
    );
    expect(pending.items).toHaveLength(2);
    for (const incident of pending.items) {
      expect(incident).toMatchObject({
        siteId: original.siteId,
        originalUrl: original.originalUrl,
        enhancedUrl: original.enhancedUrl,
        kind: original.kind,
        status: 'pending',
        version: 1,
      });
    }
  });

  it('keeps a dated history for each incident and retains pending when the visitor requests evidence', async () => {
    await expect(
      post('/incidents/demo-depth/review', {
        version: 1,
        decision: 'needs_evidence',
      }),
    ).rejects.toMatchObject({ status: 422 });
    const pending = await post<Incident>('/incidents/demo-depth/review', {
      version: 1,
      decision: 'needs_evidence',
      reason: '  深度数据缺失  ',
      note: ' 请补采一帧 ',
    });
    expect(pending).toMatchObject({ status: 'pending', version: 2 });
    expect(
      (await demoRequest<List<Incident>>('/incidents?status=pending')).items,
    ).toContainEqual(expect.objectContaining({ id: 'demo-depth' }));
    await expect(
      post('/incidents/demo-depth/review', {
        version: 1,
        decision: 'confirmed',
      }),
    ).rejects.toMatchObject({ status: 409 });
    vi.advanceTimersByTime(1_000);
    await post('/incidents/demo-depth/review', {
      version: 2,
      decision: 'confirmed',
      reason: '补采完成',
    });
    expect(await demoRequest('/incidents/demo-depth/history')).toMatchObject({
      total: 2,
      items: [
        {
          actor: '演示访客',
          decision: 'confirmed',
          reason: '补采完成',
          note: '',
          occurredAt: '2026-11-20T10:00:01.000Z',
        },
        {
          actor: '演示访客',
          decision: 'needs_evidence',
          reason: '深度数据缺失',
          note: '请补采一帧',
          occurredAt: '2026-11-20T10:00:00.000Z',
        },
      ],
    });
    expect(await demoRequest('/incidents/demo-person/history')).toMatchObject({
      total: 0,
    });
    resetDemo();
    expect(await demoRequest('/incidents/demo-depth/history')).toMatchObject({
      total: 0,
    });
  });

  it('leaves cancelled replay jobs cancelled, without collecting files or enabling admin writes', async () => {
    const job = await post<Job>('/jobs', sampleJob);
    const cancelled = await post<Job>(`/jobs/${job.id}/cancel`, {
      version: job.version,
    });
    expect(cancelled.status).toBe('CANCELLED');
    vi.advanceTimersByTime(10_000);
    expect(await demoRequest<Job>(`/jobs/${job.id}`)).toMatchObject({
      status: 'CANCELLED',
      incidentId: null,
    });
    expect(await demoRequest('/incidents')).toMatchObject({ total: 3 });

    await expect(
      post('/jobs', { ...sampleJob, assetId: 'external-media' }),
    ).rejects.toMatchObject({ status: 422 });
    await expect(
      demoRequest('/assets', { method: 'POST', body: new FormData() }),
    ).rejects.toMatchObject({ status: 404 });
    await expect(post('/scene-rules', {})).rejects.toMatchObject({
      status: 404,
    });
  });

  it('returns inspectable citations for fixture topics and abstains when no sample supports the question', async () => {
    const search = await post<List<Knowledge>>('/knowledge/search', {
      query: '深度',
    });
    expect(search.items.map(({ id }) => id)).toEqual(['sop-depth']);
    const response = await post<ChatResult>('/agent/chat', {
      incidentId: 'demo-person',
      message: '这个事件怎么复核？',
    });
    expect(response.mode).toBe('rules');
    expect(response.citations[0]).toMatchObject({
      id: 'sop-person',
      content: expect.stringContaining('原始图'),
    });
    const noEvidence = await post<ChatResult>('/agent/chat', {
      incidentId: 'demo-person',
      message: '用什么证据能解释木星的卫星？',
    });
    expect(noEvidence.citations).toEqual([]);
    expect(noEvidence.answer).not.toContain('木星');
    expect(JSON.stringify(await demoRequest('/audit'))).not.toContain('木星');
  });
});
