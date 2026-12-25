import type {
  RuleDefinition,
  RuleResult,
  SceneRule,
} from './features/sceneRuleTypes';
import { publicAsset } from './features/publicAsset';
import type {
  Asset,
  Audit,
  ChatResult,
  Evidence,
  Incident,
  Job,
  Knowledge,
  List,
  ModelsResponse,
  Session,
  Settings,
  Site,
} from './types';

export class DemoRequestError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'DemoRequestError';
  }
}

const currentSession: Session = {
  user: {
    id: 'visitor',
    name: '演示访客',
    role: 'operator',
    tenantId: 'browser-demo',
  },
  csrfToken: '',
  demo: true,
};
const sites: Site[] = [
  { id: 'demo-site', name: '仓库东侧' },
  { id: 'demo-loading', name: '物流装卸区' },
];
const originalUrl = publicAsset('demo/warehouse-original.png');
const enhancedUrl = publicAsset('demo/warehouse-enhanced.png');
const sampleAssetId = 'demo-asset';
const sampleIncidentId = 'demo-person';
const maximumLocalJobs = 30;

const provenance: Evidence = {
  id: 'demo-provenance',
  title: '演示图像与检测框说明',
  content:
    '画面为合成仓库，左右对比使用预制曝光示意。检测框、区域和置信度为演示标注。',
};
const guidance = [
  {
    id: 'sop-person',
    title: '装卸区域人员复核 SOP',
    content:
      '先查看原始图、区域边界与人员位置，再查值班名单或进出记录。单张图无法证明目标移动轨迹，最终结论由人工复核。',
    keywords: /人员|入侵|进入|越界|区域|告警|装卸|轨迹|roi|person/i,
  },
  {
    id: 'sop-light',
    title: '低照度画面检查 SOP',
    content:
      '保留原始 RGB 画面，对比增强示意图后检查曝光、补光和镜头状态。图像增强帮助查看细节，但亮度变化不能替代事件证据。',
    keywords:
      /低照度|亮度|模糊|黑暗|画面|曝光|增强|补光|镜头|清晰|融合|rgb|红外/i,
  },
  {
    id: 'sop-depth',
    title: '深度数据缺失处理 SOP',
    content:
      '检查遮挡、传感器连接与标定，保留缺失区域和原始读数。无效或缺失的深度读数不能用于判断现场是否存在物体。',
    keywords: /深度|传感器|遮挡|标定|缺失|depth/i,
  },
];

const ruleDefinition: RuleDefinition = {
  siteId: 'demo-site',
  name: '装卸区域人员 · 连续样本复核',
  sourceId: 'CAM-DEMO-04',
  enabled: true,
  classes: ['person'],
  minConfidence: 0.7,
  roi: [
    [0.43, 0.36],
    [0.83, 0.36],
    [0.96, 0.95],
    [0.28, 0.95],
  ],
  anchor: 'bottom_center',
  minSamples: 2,
  minPresenceSeconds: 5,
  maxGapSeconds: 15,
  cooldownSeconds: 120,
};

const modelCatalog: ModelsResponse = {
  items: [
    {
      id: 'co-detr-reference',
      name: 'Co-DETR · Swin-L',
      version: 'VisionOps 模型基线',
      classes: [
        'person',
        'boat',
        'animal',
        'seat',
        'sign',
        'bicycle',
        'car',
        'ball',
        'light',
        'garbage can',
        'uav',
        'tricycle',
      ],
      status: '基线说明',
      device: '独立 CPU Worker',
      description:
        '原项目的固定视觉模型。公开演示展示合成标注、处理界面和人工复核流程。',
    },
    {
      id: 'quality-reference',
      name: '图像质量检查',
      version: 'VisionOps 质量基线',
      classes: [],
      status: '样例回放',
      device: '浏览器',
      description:
        '查看原图和增强示意的对比，体验低照度、深度缺失及人工复核流程。',
    },
  ],
  capabilities: { existingModel: false, training: false },
};
const demoSettings: Settings = {
  demo: true,
  storageBackend: '公开样例 · 浏览器会话',
  queueBackend: '样例任务 · 浏览器模拟',
  modelAvailable: false,
  agentProvider: 'rules',
  limits: { uploadMb: 0, maxQueuedJobs: maximumLocalJobs },
};

type LocalJob = { job: Job; submittedAt: number; source: Incident };
type ReviewDecision = 'confirmed' | 'dismissed' | 'needs_evidence';
type ReviewRecord = {
  id: string;
  actor: string;
  occurredAt: string;
  decision: ReviewDecision;
  reason: string;
  note: string;
};

function fixtureState(now: number) {
  const minutesAgo = (minutes: number) =>
    new Date(now - minutes * 60_000).toISOString();
  const definitions = [
    {
      id: sampleIncidentId,
      title: '限制区域人员待复核',
      kind: 'intrusion',
      site: sites[0],
      cameraName: '东侧通道 · CAM-04',
      minutes: 0,
      originalUrl,
      enhancedUrl,
      asset: { id: sampleAssetId, size: 1_830_905, mimeType: 'image/png' },
      quality: undefined,
    },
    {
      id: 'demo-lights',
      title: '夜间画面亮度不足',
      kind: 'darkness',
      site: sites[1],
      cameraName: '装卸平台 · CAM-02',
      minutes: 14,
      originalUrl: publicAsset('demo/lowlight-dock.webp'),
      enhancedUrl: publicAsset('demo/lowlight-dock.webp'),
      asset: { id: 'demo-asset-lowlight', size: 82_178, mimeType: 'image/webp' },
      quality: { demoExposureBoost: true },
    },
    {
      id: 'demo-depth',
      title: '深度数据缺失待检查',
      kind: 'depth_missing',
      site: sites[0],
      cameraName: '东侧通道 · CAM-06',
      minutes: 38,
      originalUrl: publicAsset('demo/depth-aisle.webp'),
      enhancedUrl: '',
      asset: { id: 'demo-asset-depth', size: 171_070, mimeType: 'image/webp' },
      quality: { demoRgbOnly: true },
    },
  ] as const;
  const incidents = definitions.map((definition, index): Incident => {
    const { id, title, kind, site, cameraName, minutes } = definition;
    const { id: evidenceId, title: evidenceTitle, content } = guidance[index];
    return {
      id,
      title,
      kind,
      siteId: site.id,
      siteName: site.name,
      cameraName,
      status: 'pending',
      version: 1,
      occurredAt: minutesAgo(minutes),
      originalUrl: definition.originalUrl,
      enhancedUrl: definition.enhancedUrl,
      thumbnailUrl: definition.originalUrl,
      sourceType: 'demo',
      mediaType: 'image',
      videoUrl: null,
      durationSeconds: null,
      modelVersion: '合成样例 · 预置结果',
      quality: definition.quality,
      boxes:
        kind === 'intrusion'
          ? [
              {
                x: 0.667,
                y: 0.434,
                width: 0.055,
                height: 0.238,
                label: 'person',
                score: 0.89,
              },
            ]
          : [],
      roi: kind === 'intrusion' ? ruleDefinition.roi : [],
      evidence: [provenance, { id: evidenceId, title: evidenceTitle, content }],
      analysis: {
        mode: 'rules',
        summary: content,
        steps: [
          { label: '读取合成现场样例', status: 'done' },
          { label: '匹配适用的作业规范', status: 'done' },
          { label: '等待人工复核', status: 'pending' },
        ],
      },
    };
  });
  const knowledge = guidance.map(({ id, title, content }): Knowledge => ({
    id,
    title,
    content,
    version: 1,
    scope: '演示作业规范',
    updatedAt: minutesAgo(60),
  }));
  const initialJob: Job = {
    id: 'demo-job-seed',
    title: '仓库东侧 · 已完成的样例回放',
    status: 'SUCCEEDED',
    version: 3,
    progress: 100,
    stage: '样例结果可复核',
    createdAt: minutesAgo(3),
    updatedAt: minutesAgo(2),
    assetId: sampleAssetId,
    incidentId: sampleIncidentId,
    error: null,
    mode: 'quality',
  };
  const jobs: LocalJob[] = [
    { job: initialJob, submittedAt: now - 180_000, source: incidents[0] },
  ];
  const assets = definitions.map((definition): Asset => ({
    ...definition.asset,
    name: definition.title + ' · RGB 样例',
    originalUrl: definition.originalUrl,
    createdAt: minutesAgo(definition.minutes + 4),
  }));
  const rule: SceneRule = {
    ...ruleDefinition,
    id: 'demo-rule-person',
    version: 1,
    createdAt: minutesAgo(60),
    updatedAt: minutesAgo(60),
  };
  const evaluation: RuleResult = {
    id: 'demo-rule-result',
    ruleVersion: rule.version,
    incidentId: sampleIncidentId,
    incidentVersion: 1,
    sourceId: rule.sourceId,
    capturedAt: minutesAgo(3),
    state: 'candidate',
    shouldEmit: true,
    matchedCount: 1,
    consecutiveSamples: 2,
    observedPresenceSeconds: 8,
    summary: '预置演练：连续两个样例满足区域与置信度条件。',
    requiresReview: true,
  };
  const audit: Audit[] = [
    {
      id: 'demo-audit-seed',
      action: '加载合成事件',
      actor: '演示数据',
      note: '恢复固定合成样例',
      createdAt: minutesAgo(4),
    },
  ];
  return {
    incidents,
    jobs,
    assets,
    knowledge,
    rule,
    evaluation,
    audit,
    reviews: new Map<string, ReviewRecord[]>(),
    sequence: 0,
  };
}

let state = fixtureState(Date.now());

export function resetDemo() {
  state = fixtureState(Date.now());
}

const nowIso = () => new Date().toISOString();

function addAudit(action: string, note: string) {
  state.audit.unshift({
    id: `demo-audit-${++state.sequence}`,
    action,
    note,
    actor: currentSession.user.name,
    createdAt: nowIso(),
  });
  if (state.audit.length > 80) state.audit.pop();
}

function refreshJobs() {
  const now = Date.now();
  for (const entry of state.jobs) {
    const job = entry.job;
    if (job.status !== 'QUEUED' && job.status !== 'RUNNING') continue;
    const elapsed = now - entry.submittedAt;
    if (elapsed >= 3_400) {
      const result: Incident = {
        ...entry.source,
        id: `demo-result-${job.id.slice('demo-job-'.length)}`,
        title: job.title,
        status: 'pending',
        version: 1,
        occurredAt: nowIso(),
      };
      state.incidents.unshift(result);
      Object.assign(job, {
        status: 'SUCCEEDED',
        version: 3,
        progress: 100,
        stage: '样例结果可复核',
        incidentId: result.id,
        updatedAt: result.occurredAt,
      } satisfies Partial<Job>);
      addAudit('样例任务完成', '可打开预置结果进行复核');
    } else if (elapsed >= 650) {
      Object.assign(job, {
        status: 'RUNNING',
        version: 2,
        progress: elapsed < 2_000 ? 32 : 74,
        stage: elapsed < 2_000 ? '载入合成图像' : '准备预置对比与证据',
        updatedAt: nowIso(),
      } satisfies Partial<Job>);
    }
  }
}

function list<T>(
  items: T[],
  params: URLSearchParams,
  defaultLimit = 50,
): List<T> {
  const requested = Number(params.get('limit') ?? defaultLimit);
  const limit =
    Number.isInteger(requested) && requested > 0
      ? Math.min(requested, 100)
      : defaultLimit;
  const cursor = params.get('cursor');
  const offset =
    cursor && /^sample-\d{1,3}$/.test(cursor) ? Number(cursor.slice(7)) : 0;
  return {
    items: items.slice(offset, offset + limit),
    total: items.length,
    nextCursor:
      offset + limit < items.length ? `sample-${offset + limit}` : null,
  };
}

function findIncident(id: unknown): Incident {
  const incident = state.incidents.find((item) => item.id === id);
  if (!incident) throw new DemoRequestError(404, '未找到这条演示事件。');
  return incident;
}

function findJob(id: string) {
  const job = state.jobs.find((item) => item.job.id === id)?.job;
  if (!job) throw new DemoRequestError(404, '未找到这条样例任务。');
  return job;
}

function jobMatches(job: Job, filter: string | null) {
  if (filter === 'active')
    return ['QUEUED', 'RUNNING', 'CANCEL_REQUESTED'].includes(job.status);
  if (filter === 'done') return job.status === 'SUCCEEDED';
  if (filter === 'other') return ['FAILED', 'CANCELLED'].includes(job.status);
  return true;
}

function parseBody(options: RequestInit): Record<string, unknown> {
  if (options.body == null) return {};
  if (typeof options.body === 'string') {
    try {
      const payload = JSON.parse(options.body) as unknown;
      if (payload && typeof payload === 'object' && !Array.isArray(payload)) {
        return payload as Record<string, unknown>;
      }
    } catch {
      /* Invalid JSON receives the same public validation message. */
    }
  }
  throw new DemoRequestError(400, '演示只接受预置任务或文本参数。');
}

function createSampleJob(body: Record<string, unknown>) {
  if (body.mode !== undefined && body.mode !== 'quality') {
    throw new DemoRequestError(422, '请选择公开演示提供的合成样例。');
  }
  const source =
    body.sourceIncidentId === undefined
      ? state.incidents.find(
          (incident) =>
            !incident.id.startsWith('demo-result-') &&
            (body.siteId === undefined
              ? incident.id === sampleIncidentId
              : incident.siteId === body.siteId),
        )
      : findIncident(body.sourceIncidentId);
  if (!source || (body.siteId !== undefined && body.siteId !== source.siteId)) {
    throw new DemoRequestError(422, '样例与当前场地不一致，请重新选择。');
  }
  const asset = state.assets.find(
    (item) => item.originalUrl === source.originalUrl,
  );
  if (
    !asset ||
    (body.assetId !== undefined &&
      body.assetId !== sampleAssetId &&
      body.assetId !== asset.id)
  ) {
    throw new DemoRequestError(422, '请选择与当前事件对应的合成素材。');
  }
  if (state.jobs.length >= maximumLocalJobs) {
    let reusable = state.jobs.length - 1;
    while (
      reusable >= 0 &&
      !['SUCCEEDED', 'CANCELLED', 'FAILED'].includes(
        state.jobs[reusable].job.status,
      )
    ) {
      reusable -= 1;
    }
    if (reusable < 0)
      throw new DemoRequestError(429, '样例任务暂时已满，请等待完成后再试。');
    state.jobs.splice(reusable, 1);
  }
  // Keep only fixture-controlled fields. A visitor-provided title or file never enters the demo state.
  const timestamp = nowIso();
  const job: Job = {
    id: `demo-job-${++state.sequence}`,
    title: `${source.siteName} · 样例分析回放`,
    status: 'QUEUED',
    version: 1,
    progress: 0,
    stage: '等待演示队列',
    createdAt: timestamp,
    updatedAt: timestamp,
    assetId: asset.id,
    incidentId: null,
    error: null,
    mode: 'quality',
  };
  state.jobs.unshift({
    job,
    submittedAt: Date.now(),
    source: structuredClone(source),
  });
  addAudit('创建样例分析任务', `回放「${source.title}」`);
  return job;
}

function reviewText(value: unknown, limit: number, label: string) {
  if (value === undefined) return '';
  if (typeof value === 'string' && value.trim().length <= limit)
    return value.trim();
  throw new DemoRequestError(422, `${label}不能超过 ${limit} 个字符。`);
}

function reviewIncident(id: string, options: RequestInit) {
  const incident = findIncident(id);
  const {
    version,
    decision,
    reason: rawReason,
    note: rawNote,
  } = parseBody(options);
  if (
    decision !== 'confirmed' &&
    decision !== 'dismissed' &&
    decision !== 'needs_evidence'
  ) {
    throw new DemoRequestError(422, '请选择一个演示复核结论。');
  }
  if (incident.version !== version || incident.status !== 'pending') {
    throw new DemoRequestError(409, '样例事件已更新，请刷新后查看。');
  }
  const reason = reviewText(rawReason, 40, '复核原因');
  const note = reviewText(rawNote, 200, '复核备注');
  if (decision === 'needs_evidence' && !reason && !note) {
    throw new DemoRequestError(422, '请填写需要补采的证据。');
  }
  incident.status = decision === 'needs_evidence' ? 'pending' : decision;
  incident.version += 1;
  const history = state.reviews.get(id) ?? [];
  history.unshift({
    id: `demo-review-${++state.sequence}`,
    actor: currentSession.user.name,
    occurredAt: nowIso(),
    decision,
    reason,
    note,
  });
  state.reviews.set(id, history);
  const reviewLabel = {
    confirmed: '确认样例事件',
    dismissed: '将样例标记为误报',
    needs_evidence: '记录待补证，保留待复核',
  }[decision];
  addAudit('人工复核样例', reviewLabel);
  return incident;
}

function answerQuestion(body: Record<string, unknown>): ChatResult {
  const incident = findIncident(body.incidentId);
  const message = typeof body.message === 'string' ? body.message.trim() : '';
  if (!message || message.length > 2000) {
    throw new DemoRequestError(422, '请输入一个不超过 2000 字的演示问题。');
  }
  const topicalKeys = guidance.filter(({ keywords }) => keywords.test(message));
  const generic = message.replace(/[\s，。！？，.!?]/g, '');
  const contextual =
    /^(?:(?:这个|这条|当前|该|本条)?(?:事件|样例|告警))?(?:(?:该|应该)?(?:怎么|如何)(?:复核|核实|确认|处置|处理|检查)|(?:有什么|有哪些)证据|为什么需要人工复核|怎么看|怎么办|复核建议|给出复核建议)$/.test(
      generic,
    );
  const matches = topicalKeys.length
    ? topicalKeys
    : contextual
      ? guidance.filter(({ id }) =>
          incident.evidence.some((item) => item.id === id),
        )
      : [];
  const citations = matches
    .slice(0, 2)
    .map(({ id, title, content }) => ({ id, title, content }));
  return {
    answer: citations.length
      ? `演示规范给出的检查步骤：${citations.map(({ content }) => content).join(' ')}`
      : '这组演示资料没有能支持该问题的引用。可以试试询问当前事件怎么复核、区域人员如何核验，或低照度和深度缺失该怎样处理。',
    mode: 'rules',
    citations,
    steps: [
      { label: '匹配演示作业规范', status: 'done' },
      {
        label: citations.length ? '返回可查看的引用' : '未找到相关依据',
        status: 'done',
      },
    ],
    runId: `demo-query-${++state.sequence}`,
  };
}

function dispatch(path: string, options: RequestInit): unknown {
  if (!path.startsWith('/') || path.startsWith('//')) {
    throw new DemoRequestError(400, '演示只接受本页面的请求。');
  }
  const [route, query] = path.split('?', 2);
  const params = new URLSearchParams(query);
  const method = options.method?.toUpperCase() ?? 'GET';
  const [, resource, id, action, extra] = route.split('/');
  if (extra !== undefined)
    throw new DemoRequestError(404, '公开演示没有开放此操作。');
  if (resource === 'jobs' || resource === 'incidents' || route === '/audit')
    refreshJobs();

  if (resource === 'auth' && !action) {
    if (
      (method === 'GET' && id === 'me') ||
      (method === 'POST' && id === 'demo')
    )
      return currentSession;
    if (method === 'POST' && id === 'logout') {
      resetDemo();
      return undefined;
    }
  }
  if (resource === 'incidents') {
    if (method === 'GET' && !action && id) return findIncident(id);
    if (method === 'GET' && id && action === 'history') {
      findIncident(id);
      return list(state.reviews.get(id) ?? [], params);
    }
    if (method === 'GET' && !id && !action) {
      const site = params.get('siteId');
      const filter = params.get('status');
      const query = (params.get('q') ?? '').trim().toLowerCase();
      return list(
        state.incidents.filter(
          (item) =>
            (!site || item.siteId === site) &&
            (!filter || filter === 'all' || item.status === filter) &&
            (!query ||
              [item.title, item.siteName, item.cameraName].some((part) =>
                part.toLowerCase().includes(query),
              )),
        ),
        params,
      );
    }
    if (method === 'POST' && id && action === 'review')
      return reviewIncident(id, options);
  }
  if (resource === 'jobs') {
    if (method === 'GET' && !action) {
      return id
        ? findJob(id)
        : list(
            state.jobs
              .map(({ job }) => job)
              .filter((job) => jobMatches(job, params.get('status'))),
            params,
            20,
          );
    }
    if (method === 'POST' && !id && !action)
      return createSampleJob(parseBody(options));
    if (method === 'POST' && id && action === 'cancel') {
      const job = findJob(id);
      if (
        parseBody(options).version !== job.version ||
        !['QUEUED', 'RUNNING'].includes(job.status)
      ) {
        throw new DemoRequestError(409, '样例任务状态已变化，请刷新后查看。');
      }
      Object.assign(job, {
        status: 'CANCELLED',
        version: job.version + 1,
        stage: '样例任务已取消',
        updatedAt: nowIso(),
      } satisfies Partial<Job>);
      addAudit('取消样例任务', '模拟队列停止执行');
      return job;
    }
  }
  if (method === 'POST' && route === '/agent/chat')
    return answerQuestion(parseBody(options));
  if (method === 'POST' && route === '/knowledge/search') {
    const { query } = parseBody(options);
    const text = typeof query === 'string' ? query.trim().toLowerCase() : '';
    const matched = guidance
      .filter(
        ({ keywords, title, content }) =>
          text &&
          (keywords.test(text) ||
            `${title} ${content}`.toLowerCase().includes(text)),
      )
      .map(({ id: evidenceId }) => evidenceId);
    return {
      ...list(
        state.knowledge.filter((item) => matched.includes(item.id)),
        params,
      ),
      mode: '浏览器内关键词匹配',
    };
  }
  if (method === 'GET' && resource === 'scene-rules') {
    const site = params.get('siteId');
    if (!id && !action)
      return list(
        !site || state.rule.siteId === site ? [state.rule] : [],
        params,
      );
    if (id === state.rule.id && action === 'evaluations')
      return list([state.evaluation], params);
    if (id === state.rule.id && action === 'history') {
      return list(
        [
          {
            version: state.rule.version,
            definition: ruleDefinition,
            definitionHash: '公开样例（未连接版本存储）',
            createdAt: state.rule.createdAt,
          },
        ],
        params,
      );
    }
  }
  if (method === 'GET') {
    switch (route) {
      case '/sites':
        return list(sites, params);
      case '/assets':
        return list(state.assets, params);
      case '/experiments':
        return list([], params);
      case '/models':
        return modelCatalog;
      case '/settings':
        return demoSettings;
      case '/knowledge':
        return list(state.knowledge, params);
      case '/audit':
        return list(state.audit, params, 80);
      case '/operations/status':
        return {
          database: 'browser-memory',
          worker: {
            status: 'OFFLINE',
            heartbeatAgeSeconds: null,
            quarantined: false,
          },
        };
      case '/storage': {
        const usedBytes = state.assets.reduce(
          (bytes, item) => bytes + item.size,
          0,
        );
        return {
          quotaBytes: usedBytes,
          usedBytes,
          reservedBytes: 0,
          inventoryComplete: true,
        };
      }
    }
  }
  throw new DemoRequestError(404, '公开演示没有开放此操作。');
}

export async function demoRequest<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  options.signal?.throwIfAborted();
  return structuredClone(dispatch(path, options)) as T;
}
