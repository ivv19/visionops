import { useEffect, useMemo, useRef, useState } from 'react';
import type { DragEvent, ReactNode } from 'react';
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Crop,
  Download,
  FileCheck2,
  ClipboardList,
  TextCursorInput,
  Focus,
  ImagePlus,
  Images,
  ListChecks,
  Moon,
  Save,
  FolderOpen,
  ShieldCheck,
  Sparkles,
  ScanText,
  Upload,
  X,
  ZoomIn,
} from 'lucide-react';
import {
  enhancePhoto,
  inspectPhoto,
  inspectPhotoRegion,
} from '../features/photoProcessing';
import type { PhotoMode } from '../features/photoProcessing';
import { photoFilename, usePhotoUrl } from '../features/photoObjectUrl';
import {
  deletePhotoDraft,
  getDraftInfo,
  getPhotoDraft,
  maxBatchPhotos,
  savePhotoDraft,
} from '../features/photoDraft';
import type { ReviewDecision } from '../features/photoDraft';
import { getPhotoIssues } from '../features/photoQuality';
import type { PhotoQuality } from '../features/photoQuality';
import {
  describePhotoRegion,
  photoRegionPixels,
} from '../features/photoRegion';
import type { PhotoRegion } from '../features/photoRegion';
import { createReviewCsv, issueLabels } from '../features/photoRetakes';
import {
  manifestKey,
  matchManifest,
  type ManifestEntry,
} from '../features/photoManifest';
import {
  downloadCsv,
  ManifestDialog,
  ManifestStatus,
  mismatchSummary,
} from './ManifestPanel';
import { identifyPhotos, type PhotoIdentity } from '../features/photoIdentity';
import { loadTrial, trialCases } from '../features/trialCases';
import { publicAsset, standalone } from '../features/publicAsset';
import type { TrialCase, TrialSource } from '../features/trialCases';
import type { TrialTask } from '../features/trialTasks';
import { TrialCaseDialog } from './TrialCaseDialog';
import { ReadingDialog, ReadingList } from './ReadingDialog';
import { readingsCsv, type Reading } from '../features/photoReadings';
import { FollowupDialog } from './FollowupDialog';
import {
  createFollowupCsv,
  isResolved,
  type Followup,
} from '../features/photoFollowup';
import { RetakeSheet } from './RetakeSheet';
import { PhotoRegionControls, PhotoRegionOverlay } from './PhotoRegionEditor';

type Inspection = Awaited<ReturnType<typeof inspectPhoto>>;
type Decision = ReviewDecision;
type Filter = 'all' | 'pending' | 'flagged' | 'retake' | 'failed';
type QueueItem = {
  id: number;
  file: File;
  history?: Followup[];
  readings?: Reading[];
  identifier?: string;
  decision: Decision;
  note: string;
  inspection?: Inspection;
  error?: string;
  source?: TrialSource;
  task?: TrialTask;
  region?: PhotoRegion;
  regionQuality?: PhotoQuality;
  regionError?: string;
};

const limit = maxBatchPhotos;
const emptyPhoto = publicAsset('demo/lowlight-dock.webp');
const modes = [
  { id: 'auto', label: '自动', Icon: Sparkles },
  { id: 'brighten', label: '提亮', Icon: Moon },
  { id: 'sharpen', label: '锐化', Icon: Focus },
] as const;

function explanation(error: unknown) {
  return error instanceof Error
    ? error.message
    : '读取照片失败，请尝试重新导出。';
}

function queueStatus(item: QueueItem) {
  if (item.error) return { text: '读取失败', tone: 'warn' };
  if (!item.inspection) return { text: '正在检查', tone: 'muted' };
  if (item.history?.length)
    return isResolved(item.history)
      ? { text: '补拍已通过', tone: 'good' }
      : { text: '已退回重拍', tone: 'warn' };
  if (item.decision === 'retake') return { text: '需要补拍', tone: 'warn' };
  if (item.decision === 'usable') return { text: '已确认可用', tone: 'good' };
  const issues = getPhotoIssues(item.regionQuality ?? item.inspection.quality);
  return {
    text: issues.length
      ? issues.map((issue) => issueLabels[issue]).join(' · ')
      : '待人工确认',
    tone: issues.length ? 'warn' : 'muted',
  };
}

function PhotoPreview({
  item,
  mismatch,
  identity,
  onIdentify,
  onRead,
  onRemove,
  onRegionChange,
}: {
  item: QueueItem;
  mismatch?: string;
  identity: PhotoIdentity;
  onIdentify: (value: string) => void;
  onRead: (region: PhotoRegion, previous?: Reading) => void;
  onRemove: () => void;
  onRegionChange: (region?: PhotoRegion) => void;
}) {
  const [mode, setMode] = useState<PhotoMode>('auto');
  const [view, setView] = useState<'original' | 'compare' | 'enhanced'>(
    'compare',
  );
  const [split, setSplit] = useState(50);
  const [editing, setEditing] = useState(false);
  const [selectingText, setSelectingText] = useState(false);
  const [regionDraft, setRegionDraft] = useState<PhotoRegion>();
  const [regionError, setRegionError] = useState('');
  const [preview, setPreview] = useState<{
    mode: PhotoMode;
    blob?: Blob;
    error?: string;
  }>();
  const ready = item.inspection;
  const originalBlob = useMemo(
    () => (ready ? item.file.slice(0, item.file.size, ready.type) : undefined),
    [item.file, ready],
  );
  const original = usePhotoUrl(originalBlob);
  const enhancedBlob = preview?.mode === mode ? preview.blob : undefined;
  const enhanced = usePhotoUrl(enhancedBlob);

  useEffect(() => {
    if (!ready) return;
    const control = new AbortController();
    enhancePhoto(item.file, mode, control.signal).then(
      ({ blob }) => {
        if (!control.signal.aborted) setPreview({ mode, blob });
      },
      (error: unknown) => {
        if (!control.signal.aborted)
          setPreview({ mode, error: explanation(error) });
      },
    );
    return () => control.abort();
  }, [item.file, mode, ready]);

  const sideBySide = !editing && view === 'compare' && Boolean(enhanced);
  const showEnhanced = !editing && view === 'enhanced' && Boolean(enhanced);
  const edgeRatio = ready ? ready.width / ready.height : 1;

  return (
    <section className="vb-panel vb-preview" aria-label="照片预览">
      <div className="vb-preview-top">
        <h2 title={item.file.name}>{item.file.name}</h2>
        <div className="vb-preview-actions">
          {ready && !editing && (
            <div className="vb-segment" role="group" aria-label="预览方式">
              {(
                [
                  ['original', '原图'],
                  ['compare', '对比'],
                  ['enhanced', '增强'],
                ] as const
              ).map(([id, title]) => (
                <button
                  type="button"
                  key={id}
                  aria-pressed={view === id}
                  onClick={() => setView(id)}
                >
                  {title}
                </button>
              ))}
            </div>
          )}
          <button
            className="vb-icon-button"
            type="button"
            aria-label="移除当前照片"
            title="移除当前照片"
            onClick={onRemove}
          >
            <X size={17} aria-hidden="true" />
          </button>
        </div>
      </div>
      {ready && (identity.duplicate || item.identifier !== undefined) && (
        <div className="vb-identity">
          <label>
            <span>#{String(identity.number).padStart(2, '0')} · 交接标识</span>
            <input
              type="text"
              aria-label="交接标识"
              maxLength={48}
              placeholder="例如，东区 2 号泵"
              value={item.identifier ?? ''}
              onChange={(event) => onIdentify(event.currentTarget.value)}
            />
          </label>
          {identity.duplicate && (
            <small className={identity.warning ? 'vb-warn' : 'vb-good'}>
              {identity.warning || '同名已区分'}
            </small>
          )}
        </div>
      )}
      {mismatch && (
        <div className="vb-task vb-warn">
          <AlertCircle size={17} aria-hidden="true" />
          {mismatch}
        </div>
      )}
      {item.task && (
        <div className="vb-task">
          <ClipboardList size={17} aria-hidden="true" />
          <p>
            <strong>验收要求</strong>
            {item.task.requirement}
          </p>
        </div>
      )}
      <div className="vb-stage">
        {ready && original ? (
          <div
            className="vb-picture"
            style={{ aspectRatio: edgeRatio, maxWidth: `${edgeRatio * 54}vh` }}
          >
            <img
              src={showEnhanced ? enhanced : original}
              alt={showEnhanced ? '增强照片' : '原始照片'}
            />
            {sideBySide && (
              <>
                <img
                  className="vb-enhanced-layer"
                  src={enhanced}
                  alt="增强照片"
                  style={{ clipPath: `inset(0 0 0 ${split}%)` }}
                />
                <div
                  className="vb-split"
                  style={{ left: `${split}%` }}
                  aria-hidden="true"
                >
                  <span>
                    <ChevronLeft size={15} />
                    <ChevronRight size={15} />
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={split}
                  className="vb-compare-range"
                  aria-label="调整原图和增强图的对比位置"
                  aria-valuetext={`原图占 ${split}%`}
                  onChange={(event) =>
                    setSplit(event.currentTarget.valueAsNumber)
                  }
                />
              </>
            )}
            {(sideBySide || !showEnhanced) && (
              <span className="vb-picture-label">原图</span>
            )}
            {(sideBySide || showEnhanced) && (
              <span className="vb-picture-label vb-picture-label-end">
                增强
              </span>
            )}
            <PhotoRegionOverlay
              region={editing ? regionDraft : item.region}
              editing={editing}
              onChange={setRegionDraft}
            />
          </div>
        ) : (
          <p className="vb-placeholder" role={item.error ? 'alert' : 'status'}>
            {item.error ?? '正在读取照片…'}
          </p>
        )}
      </div>
      {ready && editing && (
        <>
          <PhotoRegionControls
            forText={selectingText}
            region={regionDraft}
            onChange={(value) => {
              setRegionDraft(value);
              setRegionError('');
            }}
            onCancel={() => {
              setEditing(false);
              setSelectingText(false);
              setRegionError('');
            }}
            onApply={(region) => {
              try {
                photoRegionPixels(region, ready.width, ready.height);
              } catch (error) {
                setRegionError(explanation(error));
                return;
              }
              if (selectingText) onRead(region);
              else onRegionChange(region);
              setSelectingText(false);
              setEditing(false);
            }}
          />
          {regionError && (
            <p className="vb-region-scope vb-warn" role="alert">
              {regionError}
            </p>
          )}
        </>
      )}
      {ready && (
        <div className="vb-preview-bottom">
          <div className="vb-modes" role="group" aria-label="增强方式">
            {modes.map(({ id, label, Icon }) => (
              <button
                type="button"
                className="vb-button"
                key={id}
                aria-pressed={mode === id}
                onClick={() => {
                  if (id !== mode) {
                    setPreview(undefined);
                    setMode(id);
                  }
                  if (view === 'original') setView('compare');
                }}
              >
                <Icon size={16} aria-hidden="true" />
                {label}
              </button>
            ))}
            {original && !editing && (
              <button
                className="vb-button"
                type="button"
                onClick={() => {
                  setRegionDraft(item.region);
                  setRegionError('');
                  setEditing(true);
                }}
              >
                <Crop size={16} aria-hidden="true" />
                {item.region ? '调整区域' : '框选区域'}
              </button>
            )}
            {item.region && !editing && (
              <button
                className="vb-button"
                type="button"
                onClick={() => onRegionChange(undefined)}
              >
                清除区域
              </button>
            )}
            {original && !editing && (
              <button
                className="vb-button"
                type="button"
                title="识别一行英文或数字"
                onClick={() => {
                  if (item.region) onRead(item.region);
                  else {
                    setSelectingText(true);
                    setRegionDraft(undefined);
                    setEditing(true);
                  }
                }}
              >
                <ScanText size={16} aria-hidden="true" />
                识别文字
              </button>
            )}
          </div>
          <div className="vb-download-row">
            <span>
              {ready.width} × {ready.height} px
              {Math.max(ready.width, ready.height) > 2048 &&
                ' · 下载图长边为 2048 px'}
            </span>
            {original && (
              <a
                className="vb-button vb-original-link"
                href={original}
                target="_blank"
                rel="noreferrer"
                title="在新标签页打开原尺寸照片"
              >
                <ZoomIn size={16} aria-hidden="true" />
                查看原尺寸
              </a>
            )}
            {enhanced && enhancedBlob ? (
              <a
                className="vb-button"
                href={enhanced}
                download={photoFilename(
                  item.file,
                  enhancedBlob,
                  identity.duplicate
                    ? `${String(identity.number).padStart(2, '0')}-增强`
                    : '增强',
                )}
              >
                <Download size={17} aria-hidden="true" />
                下载增强图
              </a>
            ) : (
              <span role="status" className={preview?.error ? 'vb-warn' : ''}>
                {preview?.mode === mode && preview.error
                  ? preview.error
                  : '正在生成增强图…'}
              </span>
            )}
          </div>
        </div>
      )}
      {!!item.readings?.length && (
        <ReadingList
          readings={item.readings}
          edit={(reading) => onRead(reading.region, reading)}
        />
      )}
      {item.source && (
        <details className="vb-source">
          <summary>照片来源与许可</summary>
          <p>
            {item.source.credit} · {item.source.changes}
          </p>
          <a href={item.source.sourceUrl} target="_blank" rel="noreferrer">
            原图：{item.source.title}
          </a>
          <a href={item.source.licenseUrl} target="_blank" rel="noreferrer">
            {item.source.license}
          </a>
        </details>
      )}
    </section>
  );
}

function PhotoInspector({
  item,
  onDecision,
  onNote,
  onNext,
  children,
}: {
  item?: QueueItem;
  onDecision: (decision: Decision) => void;
  onNote: (note: string) => void;
  onNext?: () => void;
  children: ReactNode;
}) {
  const fullQuality = item?.inspection?.quality;
  const quality = item?.regionQuality ?? fullQuality;
  const issues = quality ? getPhotoIssues(quality) : [];

  return (
    <section
      className="vb-panel vb-inspector"
      aria-labelledby="vb-inspector-title"
    >
      <h2 id="vb-inspector-title">质检结果</h2>
      {item && quality ? (
        <>
          <p className="vb-region-scope" role="status">
            {item.regionQuality && item.region
              ? `选中区域 · ${describePhotoRegion(item.region)}`
              : '整张原图'}
          </p>
          {item.region && !item.regionQuality && !item.regionError && (
            <p className="vb-region-scope" role="status">
              正在测量区域…
            </p>
          )}
          {item.regionError && (
            <p className="vb-region-scope vb-warn" role="alert">
              {item.regionError} 当前显示整张原图的指标。
            </p>
          )}
          <div
            className={
              issues.length ? 'vb-insight vb-warn' : 'vb-insight vb-good'
            }
          >
            {issues.length ? (
              <AlertCircle size={23} aria-hidden="true" />
            ) : (
              <ShieldCheck size={23} aria-hidden="true" />
            )}
            <div>
              <strong>
                {issues.length
                  ? issues.map((issue) => issueLabels[issue]).join('、')
                  : '未触发质检提示'}
              </strong>
              <p>
                {issues.includes('insufficient')
                  ? '有效像素不足，无法判断清晰度。请扩大选区或核对原图。'
                  : issues.includes('dark') && issues.includes('blur')
                    ? '低照度也会降低边缘响应。可对比提亮图，检查关键细节能否辨认。'
                    : item.task
                      ? '请按图上方的验收要求核对细节。'
                      : '请结合照片内容确认是否需要补拍。'}
              </p>
            </div>
          </div>
          <dl className="vb-metrics">
            <div>
              <dt>平均亮度</dt>
              <dd>
                {quality.meanLuma.toFixed(1)} <span>/ 255</span>
              </dd>
            </div>
            <div>
              <dt>暗像素占比</dt>
              <dd>{quality.darkPercent.toFixed(1)}%</dd>
            </div>
            <div>
              <dt>清晰度指标</dt>
              <dd>{quality.blurScore?.toFixed(1) ?? '无法测量'}</dd>
            </div>
          </dl>
          {item.regionQuality && fullQuality && (
            <p className="vb-region-scope">
              整张原图 · 暗像素 {fullQuality.darkPercent.toFixed(1)}% · 清晰度{' '}
              {fullQuality.blurScore?.toFixed(1) ?? '无法测量'}
            </p>
          )}
          <div className="vb-decision">
            <button
              className="vb-button vb-retake"
              type="button"
              aria-pressed={item.decision === 'retake'}
              onClick={() =>
                onDecision(item.decision === 'retake' ? 'pending' : 'retake')
              }
            >
              {item.decision === 'retake' ? '已标记补拍' : '标记补拍'}
            </button>
            <button
              className="vb-button vb-primary"
              type="button"
              aria-pressed={item.decision === 'usable'}
              onClick={() =>
                onDecision(item.decision === 'usable' ? 'pending' : 'usable')
              }
            >
              {item.decision === 'usable' ? '已确认可用' : '确认可用'}
            </button>
            {item.decision === 'retake' && (
              <label className="vb-note">
                补拍备注{' '}
                <span>{item.history?.length ? '首轮 · 只读' : '选填'}</span>
                <textarea
                  readOnly={Boolean(item.history?.length)}
                  value={item.note}
                  onChange={(event) => onNote(event.currentTarget.value)}
                  maxLength={240}
                  rows={2}
                  placeholder={
                    item.history?.length
                      ? '未填写'
                      : '例如，补拍设备铭牌，打开补光灯'
                  }
                />
              </label>
            )}
            {item.decision === 'retake' &&
              !item.history?.length &&
              item.task?.suggestion &&
              !item.note.trim() && (
                <button
                  type="button"
                  className="vb-suggest"
                  title={item.task.suggestion}
                  onClick={() => {
                    if (item.task) onNote(item.task.suggestion);
                  }}
                >
                  <TextCursorInput size={16} aria-hidden="true" />
                  填入补拍建议
                </button>
              )}
          </div>
        </>
      ) : (
        <p className="vb-panel-hint">
          {item?.error
            ? '可选择其他照片继续复核。'
            : '选中照片后，这里会显示曝光和清晰度指标。'}
        </p>
      )}
      {onNext && (
        <button type="button" className="vb-button vb-next" onClick={onNext}>
          下一张待复核 <ChevronRight size={16} aria-hidden="true" />
        </button>
      )}
      {children}
    </section>
  );
}

export function BatchPhotoWorkbench() {
  const fileInput = useRef<HTMLInputElement>(null);
  const workspace = useRef<HTMLElement>(null);
  const nextId = useRef(1);
  const sampleRequest = useRef<AbortController | null>(null);
  const dragLevel = useRef(0);
  const [items, setItems] = useState<QueueItem[]>([]);
  const [sampleBatch, setSampleBatch] = useState<TrialCase>();
  const [showTrials, setShowTrials] = useState(false);
  const [showSheet, setShowSheet] = useState(false);
  const [showFollowup, setShowFollowup] = useState(false);
  const [readingTarget, setReadingTarget] = useState<{
    id: number;
    region: PhotoRegion;
    previous?: Reading;
  }>();
  const hasReadings = items.some((item) => item.readings?.length);
  const [showManifest, setShowManifest] = useState(false);
  const [manifest, setManifest] = useState<ManifestEntry[]>();
  const [loadingSample, setLoadingSample] = useState(false);
  const [selected, setSelected] = useState<number>();
  const [retainSelection, setRetainSelection] = useState(false);
  const [filter, setFilter] = useState<Filter>('all');
  const [dragging, setDragging] = useState(false);
  const [message, setMessage] = useState('');
  const [draftInfo, setDraftInfo] =
    useState<Awaited<ReturnType<typeof getDraftInfo>>>();
  const [draftReady, setDraftReady] = useState(false);
  const [draftUnavailable, setDraftUnavailable] = useState(false);
  const [draftBusy, setDraftBusy] = useState(false);
  const [draftMatchesBatch, setDraftMatchesBatch] = useState(false);
  const identity = useMemo(() => identifyPhotos(items), [items]);
  const filenames = items.map((item) => item.file.name);
  const match = manifest && matchManifest(manifest, filenames);
  const conflicts = items.filter(
    (item) => item.inspection && identity(item).warning,
  );

  const pending = items.find((item) => !item.inspection && !item.error);
  const pendingReview = items.filter(
    (item) => item.inspection && item.decision === 'pending',
  );
  const retakes = items.filter(
    (item) => item.inspection && item.decision === 'retake',
  );
  const hasHistory = retakes.some((item) => item.history?.length);
  const outstanding = retakes.filter((item) => !isResolved(item.history));
  const waitingForRegion = (item: QueueItem) =>
    Boolean(item.region && !item.regionQuality && !item.regionError);
  const regionJob = items.find(
    (item) => item.inspection && waitingForRegion(item),
  );
  const regionFile = regionJob?.file;
  const regionId = regionJob?.id;
  const region = regionJob?.region;
  const flagged = pendingReview.filter(
    (item) =>
      item.inspection &&
      getPhotoIssues(item.regionQuality ?? item.inspection.quality).length > 0,
  );
  const failed = items.filter((item) => item.error);
  const reading = items.filter(
    (item) => !item.inspection && !item.error,
  ).length;
  const reviewed =
    items.length - reading - pendingReview.length - failed.length;
  const complete =
    items.length > 0 && reviewed === items.length && (!match || match.aligned);
  const missingNotes = retakes.filter(
    (item) => !item.history?.length && !item.note.trim(),
  );
  const remaining = [
    pendingReview.length && `${pendingReview.length} 张待复核`,
    reading && `${reading} 张读取中`,
    failed.length && `${failed.length} 张读取失败`,
    mismatchSummary(match),
  ]
    .filter(Boolean)
    .join(' · ');
  const progress = `已复核 ${reviewed}/${items.length}`;
  const handoverProgress = complete
    ? progress
    : `部分清单 · ${progress} · ${remaining}`;
  const lists = {
    all: items,
    retake: retakes,
    pending: pendingReview,
    flagged,
    failed,
  };
  const filtered = lists[filter];
  const retained = retainSelection
    ? items.find((item) => item.id === selected)
    : undefined;
  const active =
    retained ?? filtered.find((item) => item.id === selected) ?? filtered[0];
  const preview =
    active && match
      ? { ...active, task: match.matched[items.indexOf(active)] }
      : active;
  const mismatch =
    match && preview && !preview.task
      ? match.ambiguous.some(
          (name) => manifestKey(name) === manifestKey(preview.file.name),
        )
        ? '同名多份，请只保留与清单对应的一张。'
        : '清单外照片，请核对文件名或更换清单。'
      : undefined;
  const otherFlagged = flagged.filter((item) => item.id !== active?.id);
  const pendingChoices =
    filter === 'flagged' && otherFlagged.length ? otherFlagged : pendingReview;
  const nextPending =
    pendingChoices.find((item) => item.id > (active?.id ?? 0)) ??
    pendingChoices.find((item) => item.id !== active?.id);

  useEffect(() => () => sampleRequest.current?.abort(), []);

  useEffect(() => {
    let active = true;
    getDraftInfo().then(
      (info) => {
        if (active) {
          setDraftInfo(info);
          setDraftReady(true);
        }
      },
      () => {
        if (active) setDraftUnavailable(true);
      },
    );
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!pending) return;
    const control = new AbortController();
    const settle = (patch: Pick<QueueItem, 'inspection' | 'error'>) => {
      if (!control.signal.aborted)
        setItems((current) =>
          current.map((item) =>
            item.id === pending.id ? { ...item, ...patch } : item,
          ),
        );
    };
    inspectPhoto(pending.file, control.signal).then(
      (inspection) => settle({ inspection }),
      (error: unknown) => settle({ error: explanation(error) }),
    );
    return () => control.abort();
  }, [pending]);

  useEffect(() => {
    if (!regionFile || !region) return;
    const control = new AbortController();
    const settle = (
      patch: Pick<QueueItem, 'regionQuality' | 'regionError'>,
    ) => {
      if (!control.signal.aborted)
        setItems((current) =>
          current.map((item) =>
            item.id === regionId && item.region === region
              ? { ...item, ...patch }
              : item,
          ),
        );
    };
    inspectPhotoRegion(regionFile, region, control.signal).then(
      (regionQuality) => settle({ regionQuality }),
      (error: unknown) => settle({ regionError: explanation(error) }),
    );
    return () => control.abort();
  }, [regionFile, regionId, region]);

  // A duplicate can detach an existing task. Removing it can attach one again.
  function reviewChanges(next: QueueItem[], entries?: ManifestEntry[]) {
    const after =
      entries &&
      matchManifest(
        entries,
        next.map((item) => item.file.name),
      );
    return next.filter(
      (item, i) =>
        item.decision !== 'pending' &&
        match?.matched[items.indexOf(item)]?.requirement !==
          after?.matched[i]?.requirement,
    );
  }

  function confirmChanges(changed: QueueItem[]) {
    return (
      !changed.length ||
      window.confirm(
        `${changed.length} 张已复核照片的验收要求会改变，需要重新复核。已填备注和交接标识将保留。${changed.some((item) => item.history?.length) ? '受影响的补拍照片和验收历史将清除，请先导出。' : ''}继续吗？`,
      )
    );
  }

  function resetDecisions(
    current: QueueItem[],
    changed: QueueItem[],
  ): QueueItem[] {
    return current.map((item) =>
      changed.some((candidate) => candidate.id === item.id)
        ? { ...item, decision: 'pending', history: undefined }
        : item,
    );
  }

  function applyManifest(entries?: ManifestEntry[]) {
    const changed = reviewChanges(items, entries);
    if (!confirmChanges(changed)) return;
    setManifest(entries);
    setShowManifest(false);
    if (changed.length) {
      setItems((current) => resetDecisions(current, changed));
      setFilter('all');
      setSelected(changed[0].id);
      setRetainSelection(false);
    }
    setMessage(
      changed.length
        ? `验收要求已变更，${changed.length} 张照片待重新复核。`
        : '',
    );
  }

  function addFiles(
    files: { file: File; source?: TrialSource; task?: TrialTask }[],
    trial?: TrialCase,
  ) {
    if (!files.length) return;
    const replace = Boolean(sampleBatch || trial);
    const existing = replace ? [] : items;
    const added = files
      .slice(0, Math.max(0, limit - existing.length))
      .map(({ file, source, task }): QueueItem => ({
        id: nextId.current++,
        file,
        source,
        task,
        decision: 'pending',
        note: '',
      }));
    const changed = replace
      ? []
      : reviewChanges([...existing, ...added], manifest);
    if (!confirmChanges(changed)) return;
    if (replace) setManifest(undefined);
    setItems((current) =>
      replace
        ? added
        : [...resetDecisions(current, changed), ...added].slice(0, limit),
    );
    if (replace || !existing.length) setDraftMatchesBatch(false);
    setSampleBatch(trial);
    setFilter('all');
    setRetainSelection(false);
    if (added.length) setSelected(added[0].id);
    setMessage(
      added.length < files.length
        ? `每批最多 ${limit} 张，已加入 ${added.length} 张，另有 ${files.length - added.length} 张未加入。`
        : '',
    );
  }

  function importFiles(files: File[]) {
    if (!files.length || draftBusy) return;
    if (
      sampleBatch &&
      hasReadings &&
      !window.confirm('导入本机照片会清除样例读数。继续吗？')
    )
      return;
    sampleRequest.current?.abort();
    sampleRequest.current = null;
    setLoadingSample(false);
    addFiles(files.map((file) => ({ file })));
  }

  async function trySamples(trial: TrialCase) {
    if (sampleRequest.current || (trial === sampleBatch && items.length))
      return;
    if (
      (items.length || manifest) &&
      (!sampleBatch ||
        hasReadings ||
        items.some((item) => item.decision !== 'pending')) &&
      !window.confirm(
        '切换案例会替换本批照片、读数、验收清单、复核和补拍验收记录。需要保留时，请先导出。',
      )
    )
      return;
    setShowTrials(false);
    const control = new AbortController();
    sampleRequest.current = control;
    setLoadingSample(true);
    setMessage('');
    try {
      const files = await loadTrial(trial, control.signal);
      if (!control.signal.aborted) addFiles(files, trial);
    } catch (error) {
      if (!control.signal.aborted) setMessage(explanation(error));
    } finally {
      if (sampleRequest.current === control) {
        sampleRequest.current = null;
        setLoadingSample(false);
      }
    }
  }

  function clearBatch() {
    if (
      (manifest ||
        hasReadings ||
        items.some((item) => item.decision !== 'pending')) &&
      !window.confirm(
        '清空本批照片、读数、验收清单、复核和补拍验收记录？需要保留时，请先导出。',
      )
    )
      return;
    sampleRequest.current?.abort();
    setItems([]);
    setManifest(undefined);
    setDraftMatchesBatch(false);
    setSelected(undefined);
    setRetainSelection(false);
    setSampleBatch(undefined);
    setFilter('all');
    setMessage('');
  }

  function updateActive(
    patch:
      | Pick<QueueItem, 'decision'>
      | Pick<QueueItem, 'note'>
      | Pick<QueueItem, 'identifier'>,
  ) {
    if (!active?.inspection) return;
    const resetHistory = 'decision' in patch && Boolean(active.history?.length);
    if (
      resetHistory &&
      !window.confirm(
        '更改首轮判定会清除这张照片的补拍照片和验收历史，请先导出记录。继续吗？',
      )
    )
      return;
    setSelected(active.id);
    if ('decision' in patch) setRetainSelection(true);
    setItems((current) =>
      current.map((item) =>
        item.id === active.id
          ? {
              ...item,
              ...patch,
              history: resetHistory ? undefined : item.history,
            }
          : item,
      ),
    );
    setMessage('');
  }

  function removeActive() {
    if (!active) return;
    if (
      (active.decision !== 'pending' || active.readings?.length) &&
      !window.confirm('移除这张照片及其读数、复核记录、补拍照片和验收历史？')
    )
      return;
    const changed = reviewChanges(
      items.filter((item) => item.id !== active.id),
      manifest,
    );
    if (!confirmChanges(changed)) return;
    setItems((current) =>
      resetDecisions(
        current.filter((item) => item.id !== active.id),
        changed,
      ),
    );
    setRetainSelection(false);
    if (items.length === 1) {
      setSampleBatch(undefined);
      setDraftMatchesBatch(false);
      setFilter('all');
    }
    setMessage(`已移除 ${active.file.name}。`);
  }

  async function saveDraft() {
    if (draftBusy || sampleBatch || pending || !draftReady) return;
    if (!items.some((item) => item.inspection)) return;
    if (
      draftInfo &&
      !draftMatchesBatch &&
      !window.confirm('替换此前保存的本地草稿？')
    )
      return;
    setDraftBusy(true);
    try {
      const info = await savePhotoDraft({
        manifest,
        photos: items.map(
          ({
            file,
            identifier,
            decision,
            note,
            region,
            error,
            history,
            readings,
          }) =>
            error
              ? { unreadableName: file.name }
              : { file, identifier, decision, note, region, history, readings },
        ),
        selectedIndex: Math.max(
          0,
          items.findIndex((item) => item.id === active?.id),
        ),
      });
      setDraftInfo(info);
      setDraftMatchesBatch(true);
      setMessage(
        `已保存本地草稿 · ${info.photoCount} 张${failed.length ? `，其中 ${failed.length} 张读取失败，仅保留文件名` : ''}。`,
      );
    } catch {
      setMessage('本地草稿保存失败。可先导出补拍清单，再检查浏览器可用空间。');
    } finally {
      setDraftBusy(false);
    }
  }

  async function restoreDraft() {
    if (draftBusy || loadingSample || !draftInfo) return;
    if (
      (items.length || manifest) &&
      !window.confirm('恢复本地草稿会替换当前队列和验收清单。继续吗？')
    )
      return;
    setDraftBusy(true);
    try {
      const draft = await getPhotoDraft();
      if (!draft) {
        setDraftInfo(undefined);
        setMessage('没有可恢复的本地草稿。');
        return;
      }
      const restored = draft.photos.map((photo): QueueItem => {
        const id = nextId.current++;
        if ('unreadableName' in photo) {
          return {
            id,
            file: new File([], photo.unreadableName),
            decision: 'pending',
            note: '',
            error: '上次读取失败，仅保留了文件名。请移除此项后重新导入照片。',
          };
        }
        return { ...photo, id };
      });
      setItems(restored);
      setManifest(draft.manifest);
      setSampleBatch(undefined);
      setFilter('all');
      setRetainSelection(false);
      setSelected(restored[draft.selectedIndex]?.id);
      setDraftMatchesBatch(true);
      setMessage(`已恢复本地草稿 · ${restored.length} 张。`);
    } catch {
      setMessage('本地草稿读取失败，当前队列仍可继续复核。');
    } finally {
      setDraftBusy(false);
    }
  }

  async function discardDraft() {
    if (
      draftBusy ||
      !draftInfo ||
      !window.confirm('删除当前浏览器中的草稿照片与复核记录？')
    )
      return;
    setDraftBusy(true);
    try {
      await deletePhotoDraft();
      setDraftInfo(undefined);
      setDraftMatchesBatch(false);
      setMessage('已删除本地草稿。');
    } catch {
      setMessage('本地草稿删除失败，请重试。');
    } finally {
      setDraftBusy(false);
    }
  }

  function exportCsv(scope: 'retakes' | 'all') {
    if (regionJob || pending || (scope === 'all' ? !complete : !retakes.length))
      return;
    const title =
      scope === 'all' ? '复核记录' : complete ? '补拍清单' : '部分补拍清单';
    const csv = createReviewCsv(
      items.flatMap((item, index) => {
        const quality = item.regionQuality ?? item.inspection?.quality;
        return quality &&
          item.decision !== 'pending' &&
          (scope === 'all' || item.decision === 'retake')
          ? [
              {
                filename: item.file.name,
                identifier: identity(item).label,
                requirement: match
                  ? (match.matched[index]?.requirement ?? '')
                  : undefined,
                number: index + 1,
                decision: item.decision,
                issues: getPhotoIssues(quality),
                quality,
                note: item.note,
                region: item.regionQuality ? item.region : undefined,
              },
            ]
          : [];
      }),
      handoverProgress,
    );
    const prefix = sampleBatch
      ? `VisionOps-${trialCases[sampleBatch].title}`
      : 'VisionOps';
    downloadCsv(`${prefix}-${title}.csv`, csv);
    setMessage(
      `已生成 ${scope === 'all' ? items.length : retakes.length} 张照片的${title}。`,
    );
  }

  function saveFollowup(history: Followup[]) {
    if (!active || active.decision !== 'retake') return;
    setItems((current) =>
      current.map((item) =>
        item.id === active.id ? { ...item, history } : item,
      ),
    );
    setShowFollowup(false);
    setMessage(
      history.length < (active.history?.length ?? 0)
        ? '已撤销最近一次验收。'
        : isResolved(history)
          ? '补拍已通过，已从待补拍清单移除。'
          : '已退回重拍，待补拍清单已更新。',
    );
  }

  function exportFollowup(scope: 'all' | 'open') {
    const tasks = retakes.map((item) => {
      const index = items.indexOf(item);
      return {
        number: index + 1,
        filename: item.file.name,
        identifier: identity(item).label,
        requirement: match?.matched[index]?.requirement,
        note: item.note,
        history: item.history ?? [],
      };
    });
    const title = scope === 'all' ? '补拍验收记录' : '待补拍清单';
    downloadCsv(
      'VisionOps-' + title + '.csv',
      createFollowupCsv(tasks, handoverProgress, scope),
    );
    setMessage('已生成' + title + '。');
  }

  function editNote(item: QueueItem) {
    setShowSheet(false);
    setFilter('retake');
    setSelected(item.id);
    setRetainSelection(false);
    setMessage('');
    requestAnimationFrame(() =>
      workspace.current
        ?.querySelector<HTMLTextAreaElement>('.vb-note textarea')
        ?.focus(),
    );
  }

  function onDrop(event: DragEvent<HTMLElement>) {
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    if (
      showSheet ||
      showManifest ||
      showTrials ||
      showFollowup ||
      readingTarget
    )
      return;
    dragLevel.current = 0;
    setDragging(false);
    importFiles(Array.from(event.dataTransfer.files));
  }

  return (
    <main
      ref={workspace}
      className="vo-container vb-main"
      onDragEnter={(event) => {
        if (
          !showSheet &&
          !showFollowup &&
          !readingTarget &&
          !showManifest &&
          !showTrials &&
          event.dataTransfer.types.includes('Files')
        ) {
          event.preventDefault();
          dragLevel.current++;
          setDragging(true);
        }
      }}
      onDragOver={(event) => {
        if (event.dataTransfer.types.includes('Files')) event.preventDefault();
      }}
      onDragLeave={(event) => {
        if (
          event.dataTransfer.types.includes('Files') &&
          --dragLevel.current <= 0
        ) {
          dragLevel.current = 0;
          setDragging(false);
        }
      }}
      onDrop={onDrop}
    >
      <div className="vb-intro">
        <div>
          <h1>照片质检工作台</h1>
          <p>批量检查曝光和清晰度，确认后导出补拍清单。</p>
        </div>
        <div className="vb-intro-actions">
          <button
            className="vb-button vb-retake"
            type="button"
            onClick={() => setShowTrials(true)}
            disabled={loadingSample || draftBusy}
          >
            <Images size={17} aria-hidden="true" />
            {loadingSample ? '正在加载样例…' : '试用样例'}
          </button>
          {!sampleBatch && (
            <button
              className="vb-button"
              type="button"
              disabled={loadingSample || draftBusy}
              onClick={() => setShowManifest(true)}
            >
              <ClipboardList size={17} aria-hidden="true" />
              验收清单
            </button>
          )}
          <button
            className="vb-button vb-primary"
            type="button"
            disabled={draftBusy}
            onClick={() => fileInput.current?.click()}
          >
            <ImagePlus size={18} aria-hidden="true" />
            选择照片
          </button>
          <input
            ref={fileInput}
            type="file"
            accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
            multiple
            hidden
            onChange={(event) => {
              importFiles(Array.from(event.currentTarget.files ?? []));
              event.currentTarget.value = '';
            }}
          />
        </div>
      </div>
      {showManifest && (
        <ManifestDialog
          filenames={filenames}
          current={manifest}
          close={() => setShowManifest(false)}
          apply={applyManifest}
        />
      )}
      {manifest && match && (
        <ManifestStatus
          result={match}
          count={manifest.length}
          open={() => setShowManifest(true)}
        />
      )}
      {!standalone && ((items.length > 0 && !sampleBatch) || draftInfo) && (
        <section
          className="vb-draft"
          aria-label="本地草稿"
          aria-busy={draftBusy}
        >
          <span>
            {draftInfo
              ? `本地草稿 · ${draftInfo.photoCount} 张 · ${new Date(draftInfo.savedAt).toLocaleString('zh-CN')}`
              : '本地草稿'}
          </span>
          <div className="vb-draft-actions">
            {items.length > 0 && !sampleBatch && !draftUnavailable && (
              <button
                className="vb-button"
                type="button"
                onClick={() => void saveDraft()}
                disabled={
                  draftBusy ||
                  !draftReady ||
                  Boolean(pending) ||
                  items.length === failed.length
                }
              >
                <Save size={16} aria-hidden="true" />
                保存本地草稿
              </button>
            )}
            {draftInfo && (
              <>
                <button
                  className="vb-button"
                  type="button"
                  onClick={() => void restoreDraft()}
                  disabled={draftBusy || loadingSample}
                >
                  <FolderOpen size={16} aria-hidden="true" />
                  恢复本地草稿
                </button>
                <button
                  className="vb-button"
                  type="button"
                  onClick={() => void discardDraft()}
                  disabled={draftBusy}
                >
                  删除本地草稿
                </button>
              </>
            )}
          </div>
          {draftUnavailable && (
            <span>当前浏览器无法保存草稿，可导出补拍清单。</span>
          )}
        </section>
      )}
      {active && readingTarget?.id === active.id && (
        <ReadingDialog
          file={active.file}
          region={readingTarget.region}
          previous={readingTarget.previous}
          readings={active.readings ?? []}
          existingNote={active.note}
          suggestion={preview?.task?.suggestion}
          retake={
            active.decision === 'pending' && !readingTarget.previous
              ? (note) => {
                  const region = readingTarget.region;
                  setItems((current) =>
                    current.map((item) =>
                      item.id === active.id
                        ? {
                            ...item,
                            region,
                            regionQuality: undefined,
                            regionError: undefined,
                            decision: 'retake',
                            note,
                          }
                        : item,
                    ),
                  );
                  setReadingTarget(undefined);
                  setMessage('已标记补拍，保留选区和补拍要求。');
                }
              : undefined
          }
          close={() => setReadingTarget(undefined)}
          save={(readings) => {
            setItems((current) =>
              current.map((item) =>
                item.id === active.id ? { ...item, readings } : item,
              ),
            );
            setReadingTarget(undefined);
            setMessage('');
          }}
        />
      )}
      {showFollowup && active?.inspection && active.decision === 'retake' && (
        <FollowupDialog
          key={active.id}
          original={{
            file: active.file,
            type: active.inspection.type,
            quality: active.inspection.quality,
          }}
          number={identity(active).number}
          identifier={identity(active).label}
          requirement={preview?.task?.requirement}
          note={active.note}
          history={active.history ?? []}
          close={() => setShowFollowup(false)}
          save={saveFollowup}
        />
      )}
      {showSheet && outstanding.length > 0 && (
        <RetakeSheet
          entries={outstanding.map((item, index) => ({
            number: items.indexOf(item) + 1,
            filename: item.file.name,
            identifier: identity(item).label,
            note: item.history?.length
              ? [item.note, '退回意见 · ' + item.history.at(-1)?.note]
                  .filter(Boolean)
                  .join('\n')
              : item.note,
            reviewed: Boolean(item.history?.length),
            region: item.regionQuality ? item.region : undefined,
            thumbnail: item.inspection?.thumbnail,
            source: item.source,
            progress: handoverProgress,
            sample: sampleBatch ? trialCases[sampleBatch].title : undefined,
            index: index + 1,
            total: outstanding.length,
          }))}
          complete={complete}
          onEdit={(index) => editNote(outstanding[index])}
          onClose={() => setShowSheet(false)}
        />
      )}
      {showTrials && (
        <TrialCaseDialog
          active={items.length ? sampleBatch : undefined}
          onClose={() => setShowTrials(false)}
          onChoose={(id) => void trySamples(id)}
        />
      )}
      {message && (
        <p className="vb-message" role="status">
          {message}
        </p>
      )}
      <div className={`vb-grid${dragging ? ' vb-drag-active' : ''}`}>
        <section className="vb-panel vb-queue" aria-labelledby="vb-queue-title">
          <div className="vb-queue-head">
            <h2 id="vb-queue-title">
              照片队列 <span>{items.length}</span>
            </h2>
            {items.length > 0 && (
              <button
                type="button"
                aria-label="清空本批照片"
                title="清空本批照片"
                className="vb-icon-button"
                disabled={draftBusy}
                onClick={clearBatch}
              >
                <X size={18} aria-hidden="true" />
              </button>
            )}
          </div>
          <div className="vb-filters" role="group" aria-label="筛选照片">
            {(
              [
                ['all', '全部', items.length],
                ['pending', '待复核', pendingReview.length],
                ['flagged', '有提示', flagged.length],
                ['retake', '补拍', retakes.length],
                ['failed', '读取失败', failed.length],
              ] as const
            ).map(([id, label, count]) => (
              <button
                key={id}
                type="button"
                aria-label={label}
                title={`${label} ${count} 张`}
                aria-pressed={filter === id}
                onClick={() => {
                  setRetainSelection(false);
                  setFilter(id);
                }}
              >
                {label}
                <span aria-hidden="true"> {count}</span>
              </button>
            ))}
          </div>
          {filtered.length > 0 ? (
            <ul className="vb-file-list">
              {filtered.map((item) => {
                const status = queueStatus(item);
                const info = identity(item);
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      className="vb-file"
                      aria-pressed={active?.id === item.id}
                      onClick={() => {
                        setSelected(item.id);
                        setRetainSelection(false);
                        setMessage('');
                      }}
                    >
                      {item.inspection ? (
                        <img src={item.inspection.thumbnail} alt="" />
                      ) : (
                        <span className="vb-thumb-empty" aria-hidden="true">
                          <Focus size={18} />
                        </span>
                      )}
                      <span className="vb-file-meta">
                        <strong title={item.file.name}>{item.file.name}</strong>
                        {(info.duplicate || info.label) && (
                          <span
                            className={info.warning ? 'vb-warn' : 'vb-file-id'}
                            title={info.label}
                          >
                            #{String(info.number).padStart(2, '0')} ·{' '}
                            {info.label}
                          </span>
                        )}
                        <small className={`vb-${status.tone}`}>
                          {status.text}
                        </small>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="vb-panel-hint">
              {items.length
                ? '这个筛选下暂无照片。'
                : '添加照片后，从队列逐张复核。'}
            </p>
          )}
          {items.length > 0 && (
            <div className="vb-queue-foot" role="status">
              {retained && !filtered.includes(retained) && (
                <span>
                  {retained.decision === 'pending'
                    ? '当前照片已保留在详情区。'
                    : '当前照片已复核，可继续填写备注。'}
                </span>
              )}
              {sampleBatch && (
                <span>
                  {trialCases[sampleBatch].title} ·{' '}
                  {trialCases[sampleBatch].kind}
                </span>
              )}
              <span>
                {hasHistory ? '首轮 · ' : ''}已复核 {reviewed} / {items.length}{' '}
                张 · 补拍 {retakes.length} 张
              </span>
              {remaining && <span>{remaining}</span>}
              {sampleBatch && <small>导入自己的照片时将替换案例。</small>}
            </div>
          )}
        </section>
        {active && preview ? (
          <PhotoPreview
            key={active.id}
            item={preview}
            mismatch={mismatch}
            identity={identity(active)}
            onIdentify={(identifier) => updateActive({ identifier })}
            onRemove={removeActive}
            onRead={(region, previous) => {
              setSelected(active.id);
              setRetainSelection(true);
              setReadingTarget({ id: active.id, region, previous });
            }}
            onRegionChange={(region) => {
              setSelected(active.id);
              setRetainSelection(true);
              setItems((current) =>
                current.map((item) =>
                  item.id === active.id
                    ? {
                        ...item,
                        region,
                        regionQuality: undefined,
                        regionError: undefined,
                      }
                    : item,
                ),
              );
            }}
          />
        ) : (
          <section
            className="vb-panel vb-empty"
            aria-labelledby="vb-empty-title"
          >
            {items.length ? (
              <div className="vb-empty-content">
                <Images size={32} aria-hidden="true" />
                <h2 id="vb-empty-title">这里还没有照片</h2>
                <button
                  type="button"
                  className="vb-button"
                  onClick={() => setFilter('all')}
                >
                  查看全部
                </button>
              </div>
            ) : (
              <>
                <img src={emptyPhoto} alt="" />
                <div className="vb-empty-content">
                  <Upload size={30} aria-hidden="true" />
                  <h2 id="vb-empty-title">把照片拖到这里</h2>
                  <p>JPG、PNG、WebP · 每批 {limit} 张 · 单张 20 MB</p>
                </div>
              </>
            )}
          </section>
        )}
        <PhotoInspector
          item={preview}
          onDecision={(decision) => updateActive({ decision })}
          onNote={(note) => updateActive({ note })}
          onNext={
            nextPending
              ? () => {
                  if (!filtered.includes(nextPending)) setFilter('pending');
                  setSelected(nextPending.id);
                  setRetainSelection(false);
                  setMessage('');
                  if (window.innerWidth <= 1060) {
                    requestAnimationFrame(() =>
                      workspace.current
                        ?.querySelector('.vb-preview')
                        ?.scrollIntoView?.({ block: 'start' }),
                    );
                  }
                }
              : undefined
          }
        >
          {active?.history?.length ? (
            <p
              className={isResolved(active.history) ? 'vb-good' : 'vb-warn'}
              role="status"
            >
              第 {active.history.length} 轮 ·{' '}
              {isResolved(active.history) ? '补拍已通过' : '已退回重拍'}
            </p>
          ) : null}
          {!sampleBatch &&
            active?.inspection &&
            active.decision === 'retake' && (
              <button
                type="button"
                className="vb-button vf-open"
                disabled={draftBusy || loadingSample}
                onClick={() => setShowFollowup(true)}
              >
                <FileCheck2 size={17} aria-hidden="true" />
                补拍验收
              </button>
            )}
          <div className="vb-export">
            {hasReadings && (
              <button
                className="vb-button"
                type="button"
                onClick={() => {
                  const csv = readingsCsv(
                    items.map((item, index) => ({
                      number: index + 1,
                      filename: item.file.name,
                      identifier: identity(item).label,
                      readings: item.readings ?? [],
                    })),
                    sampleBatch && trialCases[sampleBatch].title,
                  );
                  downloadCsv(
                    sampleBatch
                      ? 'VisionOps-样例-读数表.csv'
                      : 'VisionOps-读数表.csv',
                    csv,
                  );
                }}
              >
                <Download size={17} aria-hidden="true" />
                导出读数表
              </button>
            )}
            {hasHistory && (
              <section className="vf-summary" aria-label="补拍进度">
                <strong>
                  补拍已通过 {retakes.length - outstanding.length} /{' '}
                  {retakes.length}
                </strong>
                {outstanding.length > 0 && (
                  <button
                    className="vb-button"
                    type="button"
                    disabled={Boolean(pending || regionJob)}
                    onClick={() => exportFollowup('open')}
                  >
                    <Download size={17} aria-hidden="true" />
                    导出待补拍清单
                  </button>
                )}
                <button
                  className="vb-button"
                  type="button"
                  disabled={Boolean(pending || regionJob)}
                  onClick={() => exportFollowup('all')}
                >
                  <FileCheck2 size={17} aria-hidden="true" />
                  导出补拍验收记录
                </button>
              </section>
            )}
            {items.length > 0 && (
              <div role="status">
                <strong>
                  {hasHistory ? '首轮 · ' : ''}
                  可用 {reviewed - retakes.length} 张 · 补拍 {retakes.length} 张
                </strong>
                {remaining && <p>{remaining}</p>}
                {regionJob && <p>正在测量区域…</p>}
              </div>
            )}
            {conflicts.length > 0 && (
              <button
                className="vb-missing-note"
                type="button"
                onClick={() => {
                  setFilter('all');
                  setSelected(conflicts[0].id);
                  setRetainSelection(false);
                  requestAnimationFrame(() =>
                    workspace.current
                      ?.querySelector<HTMLInputElement>('.vb-identity input')
                      ?.focus(),
                  );
                }}
              >
                {conflicts.length} 张同名照片待区分
                <ChevronRight size={16} aria-hidden="true" />
              </button>
            )}
            {missingNotes.length > 0 && (
              <button
                type="button"
                className="vb-missing-note"
                onClick={() => editNote(missingNotes[0])}
              >
                {missingNotes.length} 张未写补拍备注
                <ChevronRight size={16} aria-hidden="true" />
              </button>
            )}
            {!hasHistory && (!complete || retakes.length > 0) && (
              <button
                type="button"
                className="vb-button"
                onClick={() => exportCsv('retakes')}
                disabled={!retakes.length || Boolean(pending || regionJob)}
              >
                <Download size={17} aria-hidden="true" />
                {!complete && retakes.length
                  ? '导出部分补拍清单'
                  : '导出补拍清单'}
              </button>
            )}
            {complete && (
              <button
                type="button"
                className="vb-button"
                disabled={Boolean(regionJob)}
                onClick={() => exportCsv('all')}
              >
                <FileCheck2 size={17} aria-hidden="true" />
                导出复核记录
              </button>
            )}
            {outstanding.length > 0 && (
              <button
                type="button"
                className="vb-button"
                disabled={Boolean(pending || regionJob)}
                onClick={() => setShowSheet(true)}
              >
                <ListChecks size={17} aria-hidden="true" />
                图文补拍单
              </button>
            )}
          </div>
        </PhotoInspector>
      </div>
      <footer className="vb-footer">
        <span>
          <ShieldCheck size={17} aria-hidden="true" />
          {standalone
            ? '离线单文件 · 照片和未导出的记录仅保留到页面关闭或刷新。'
            : '照片在当前设备处理，保存草稿后可在同一浏览器恢复。'}
        </span>
        <a href="#method">算法与验证</a>
      </footer>
    </main>
  );
}
