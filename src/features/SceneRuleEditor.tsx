import { useState } from 'react';
import { ApiError, errorMessage, post } from '../api';
import type { Incident, Site } from '../types';
import { Button, ErrorBanner, Modal } from '../components/ui';
import { classOptions, type Point, type RuleDefinition, type SceneRule } from './sceneRuleTypes';
const fullFrame = (): Point[] => [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
];
export function SceneRuleEditor({
  rule,
  sites,
  incidents,
  initialSite,
  onClose,
  onSaved,
  onConflict,
}: {
  rule?: SceneRule;
  sites: Site[];
  incidents: Incident[];
  initialSite: string;
  onClose: () => void;
  onSaved: () => Promise<void>;
  onConflict: (message: string) => Promise<void>;
}) {
  const [form, setForm] = useState<RuleDefinition>(
    rule ?? {
      siteId: initialSite || sites[0]?.id || '',
      name: '',
      sourceId: '',
      enabled: true,
      classes: ['person'],
      minConfidence: 0.5,
      roi: fullFrame(),
      anchor: 'bottom_center',
      minSamples: 1,
      minPresenceSeconds: 0,
      maxGapSeconds: 5,
      cooldownSeconds: 300,
    },
  );
  const [reference, setReference] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const image = incidents.find((item) => item.id === reference && item.siteId === form.siteId);
  function change<K extends keyof RuleDefinition>(key: K, value: RuleDefinition[K]) {
    setForm((previous) => ({ ...previous, [key]: value }));
  }
  async function save(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    const {
      siteId,
      name,
      sourceId,
      enabled,
      classes,
      minConfidence,
      roi,
      anchor,
      minSamples,
      minPresenceSeconds,
      maxGapSeconds,
      cooldownSeconds,
    } = form;
    const payload = {
      siteId,
      name: name.trim(),
      sourceId: sourceId.trim(),
      enabled,
      classes,
      minConfidence,
      roi,
      anchor,
      minSamples,
      minPresenceSeconds,
      maxGapSeconds,
      cooldownSeconds,
    };
    try {
      await post(rule ? `/scene-rules/${rule.id}/update` : '/scene-rules', {
        ...payload,
        ...(rule ? { version: rule.version } : {}),
      });
      await onSaved();
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) await onConflict(error.message);
      else setError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title={rule ? `编辑规则 · v${rule.version}` : '创建场景规则'}
      className="scene-editor"
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <form onSubmit={save}>
        <p className="modal-intro">
          为已保存的检测证据定义区域与持续条件。来源标签和采样时间由人工声明；当前没有连接实时摄像头，也不执行人员跟踪。
        </p>
        <div className="form-grid">
          <label className="form-label">
            规则名称
            <input
              required
              maxLength={120}
              value={form.name}
              disabled={busy}
              onChange={(event) => change('name', event.target.value)}
              placeholder="例如：装卸区域人员停留复核"
            />
          </label>
          <label className="form-label">
            所属场地
            <select
              value={form.siteId}
              disabled={busy || !!rule}
              onChange={(event) => change('siteId', event.target.value)}
            >
              {sites.map((site) => (
                <option value={site.id} key={site.id}>
                  {site.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="form-label">
          人工来源标签
          <input
            required
            maxLength={64}
            pattern="[A-Za-z0-9_\-]+"
            value={form.sourceId}
            disabled={busy}
            onChange={(event) => change('sourceId', event.target.value)}
            placeholder="例如：warehouse-east-manual"
          />
        </label>
        <fieldset className="scene-classes" disabled={busy}>
          <legend>目标类别</legend>
          {classOptions.map(([value, label]) => (
            <label key={value}>
              <input
                type="checkbox"
                checked={form.classes.includes(value)}
                onChange={(event) =>
                  change(
                    'classes',
                    event.target.checked
                      ? [...form.classes, value]
                      : form.classes.filter((item) => item !== value),
                  )
                }
              />
              {label}
            </label>
          ))}
        </fieldset>
        <div className="scene-roi-header">
          <strong>判定区域 ROI</strong>
          <select
            aria-label="区域参考原图"
            value={image?.id ?? ''}
            onChange={(event) => setReference(event.target.value)}
            disabled={busy}
          >
            <option value="">空白坐标画布</option>
            {incidents
              .filter((item) => item.siteId === form.siteId && item.sourceType === 'inference')
              .map((item) => (
                <option value={item.id} key={item.id}>
                  {item.title}
                </option>
              ))}
          </select>
        </div>
        <RoiEditor
          points={form.roi}
          onChange={(points) => change('roi', points)}
          image={image?.originalUrl}
          disabled={busy}
        />
        <div className="form-grid">
          <label className="form-label">
            最低置信度
            <input
              required
              type="number"
              min="0.3"
              max="1"
              step="0.05"
              value={form.minConfidence}
              disabled={busy}
              onChange={(event) => change('minConfidence', Number(event.target.value))}
            />
          </label>
          <label className="form-label">
            框内判定位置
            <select
              value={form.anchor}
              disabled={busy}
              onChange={(event) => change('anchor', event.target.value as RuleDefinition['anchor'])}
            >
              <option value="bottom_center">底边中心（落地点）</option>
              <option value="center">检测框中心</option>
            </select>
          </label>
          {(
            [
              ['minSamples', '最少连续样本', 1, 120, 1],
              ['minPresenceSeconds', '最短持续秒数', 0, 3600, 0.1],
              ['maxGapSeconds', '最大采样间隔（秒）', 0.1, 300, 0.1],
              ['cooldownSeconds', '重复触发冷却（秒）', 0, 86400, 1],
            ] as const
          ).map(([key, label, min, max, step]) => (
            <label className="form-label" key={key}>
              {label}
              <input
                required
                type="number"
                min={min}
                max={max}
                step={step}
                value={form[key]}
                disabled={busy}
                onChange={(event) => change(key, Number(event.target.value))}
              />
            </label>
          ))}
        </div>
        <label className="checkbox-label">
          <input
            type="checkbox"
            checked={form.enabled}
            disabled={busy}
            onChange={(event) => change('enabled', event.target.checked)}
          />
          启用此规则
        </label>
        {error && <ErrorBanner message={error} />}
        <div className="modal-footer">
          <Button type="button" disabled={busy} onClick={onClose}>
            取消
          </Button>
          <Button
            type="submit"
            variant="primary"
            busy={busy}
            disabled={
              !form.siteId ||
              !form.name.trim() ||
              !form.sourceId.trim() ||
              !form.classes.length ||
              form.roi.length < 3
            }
          >
            {rule ? '保存新版本' : '创建规则'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
function RoiEditor({
  points,
  onChange,
  image,
  disabled,
}: {
  points: Point[];
  onChange: (points: Point[]) => void;
  image?: string;
  disabled: boolean;
}) {
  const [ratio, setRatio] = useState('16 / 9');
  return (
    <div className="scene-roi">
      <button
        type="button"
        className="roi-canvas"
        style={image ? { aspectRatio: ratio } : undefined}
        aria-label="点击添加区域顶点"
        disabled={disabled || points.length >= 32}
        onClick={(event) => {
          if (event.detail === 0) {
            onChange([...points, [0.5, 0.5]]);
            return;
          }
          const bounds = event.currentTarget.getBoundingClientRect();
          if (bounds.width && bounds.height)
            onChange([
              ...points,
              [
                Math.min(
                  1,
                  Math.max(
                    0,
                    Math.round(((event.clientX - bounds.left) / bounds.width) * 1000) / 1000,
                  ),
                ),
                Math.min(
                  1,
                  Math.max(
                    0,
                    Math.round(((event.clientY - bounds.top) / bounds.height) * 1000) / 1000,
                  ),
                ),
              ],
            ]);
        }}
      >
        {image && (
          <img
            src={image}
            alt="区域参考原图"
            onLoad={(event) =>
              setRatio(`${event.currentTarget.naturalWidth} / ${event.currentTarget.naturalHeight}`)
            }
          />
        )}
        <svg viewBox="0 0 1000 600" preserveAspectRatio="none" aria-hidden="true">
          <polygon points={points.map(([x, y]) => `${x * 1000},${y * 600}`).join(' ')} />
          {points.map(([x, y], index) => (
            <g key={index}>
              <circle cx={x * 1000} cy={y * 600} r="6" />
              <text x={Math.min(970, x * 1000 + 12)} y={Math.max(25, y * 600 - 10)}>
                {index + 1}
              </text>
            </g>
          ))}
        </svg>
      </button>
      <div className="roi-tools">
        <span>按顺序点击顶点，或输入 0–1 坐标。至少 3 点，最多 32 点。</span>
        <button
          type="button"
          className="text-button"
          disabled={disabled}
          onClick={() => onChange(fullFrame())}
        >
          全图
        </button>
        <button
          type="button"
          className="text-button"
          disabled={disabled || !points.length}
          onClick={() => onChange(points.slice(0, -1))}
        >
          撤销
        </button>
        <button
          type="button"
          className="text-button"
          disabled={disabled}
          onClick={() => onChange([])}
        >
          清空
        </button>
      </div>
      <div className="roi-points">
        {points.map(([x, y], index) => (
          <div key={index}>
            <span>{index + 1}</span>
            {([x, y] as const).map((value, axis) => (
              <input
                key={axis}
                aria-label={`顶点 ${index + 1} ${axis === 0 ? 'x' : 'y'}`}
                type="number"
                step="0.01"
                min="0"
                max="1"
                value={value}
                disabled={disabled}
                onChange={(event) =>
                  onChange(
                    points.map((point, i) =>
                      i === index
                        ? (point.map((coordinate, a) =>
                            a === axis ? Number(event.target.value) : coordinate,
                          ) as Point)
                        : point,
                    ),
                  )
                }
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
