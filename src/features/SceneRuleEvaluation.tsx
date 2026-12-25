import { useState } from 'react';
import { ApiError, dateTime, errorMessage, post } from '../api';
import { useApi } from '../hooks';
import type { Incident, List } from '../types';
import { Button, Empty, ErrorBanner, Loading, Modal, Notice } from '../components/ui';
import { ruleStateLabels, type RuleResult, type SceneRule } from './sceneRuleTypes';

export function SceneRuleEvaluation({
  rule,
  canWrite,
  onClose,
  onConflict,
}: {
  rule: SceneRule;
  canWrite: boolean;
  onClose: () => void;
  onConflict: (message: string) => Promise<void>;
}) {
  const incidents = useApi<List<Incident>>(
    `/incidents?siteId=${encodeURIComponent(rule.siteId)}&limit=100`,
  );
  const history = useApi<List<RuleResult>>(`/scene-rules/${rule.id}/evaluations`);
  const [times, setTimes] = useState<Record<string, string>>({});
  const [selected, setSelected] = useState<string[]>([]);
  const [result, setResult] = useState<RuleResult[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const eligible = (incidents.data?.items ?? []).filter(
    (item) => item.kind === 'detection' && item.sourceType === 'inference',
  );
  const previous = new Map((history.data?.items ?? []).map((item) => [item.incidentId, item]));
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setResult(null);
    try {
      const samples = selected.map((id) => ({
        incidentId: id,
        incidentVersion: eligible.find((item) => item.id === id)!.version,
        capturedAt: previous.get(id)?.capturedAt ?? new Date(times[id]).toISOString(),
      }));
      samples.sort((a, b) => new Date(a.capturedAt).getTime() - new Date(b.capturedAt).getTime());
      const response = await post<List<RuleResult>>(`/scene-rules/${rule.id}/evaluate`, {
        ruleVersion: rule.version,
        sourceId: rule.sourceId,
        samples,
      });
      setResult(response.items);
      await history.refetch();
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) await onConflict(error.message);
      else setError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title={`${rule.name} · 采样评估`}
      className="scene-evaluation"
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <p className="modal-intro">
        规则 v{rule.version} · 来源标签 {rule.sourceId}
        。只接受同场地真实模型检测结果；首次提交将固定样本来源与采样时间。同一原图不能重复凑样本，候选仍需人工复核。
      </p>
      {incidents.isLoading || history.isLoading ? (
        <Loading />
      ) : incidents.isError || history.isError ? (
        <ErrorBanner
          message={errorMessage(incidents.error ?? history.error)}
          retry={() => {
            void incidents.refetch();
            void history.refetch();
          }}
        />
      ) : (
        <form onSubmit={submit}>
          {!eligible.length ? (
            <Empty
              title="还没有可评估的真实检测样本"
              description="先上传图片并使用现有检测模型完成分析。演示图片和画质检查结果不能作为规则触发证据。"
            />
          ) : (
            <>
              <p className="helper-text">
                手工声明采样时间（{zone}），提交时换算为带时区时间。最多 32 条。
              </p>
              <div className="scene-samples">
                {eligible.map((item) => {
                  const saved = previous.get(item.id);
                  const checked = selected.includes(item.id);
                  return (
                    <div className={`scene-sample ${checked ? 'is-selected' : ''}`} key={item.id}>
                      <label>
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={busy || !canWrite || (!checked && selected.length >= 32)}
                          onChange={(event) =>
                            setSelected((items) =>
                              event.target.checked
                                ? [...items, item.id]
                                : items.filter((id) => id !== item.id),
                            )
                          }
                        />
                        <span>
                          <strong>{item.title}</strong>
                          <small>
                            事件 v{item.version} · 分析时间 {dateTime(item.occurredAt)}
                          </small>
                        </span>
                      </label>
                      {saved ? (
                        <span className="helper-text">已绑定 {dateTime(saved.capturedAt)}</span>
                      ) : (
                        <input
                          aria-label={`${item.title} 采样时间`}
                          type="datetime-local"
                          step="1"
                          required={checked}
                          disabled={busy || !checked}
                          value={times[item.id] ?? ''}
                          onChange={(event) =>
                            setTimes((value) => ({ ...value, [item.id]: event.target.value }))
                          }
                        />
                      )}
                    </div>
                  );
                })}
              </div>
              <div className="modal-footer">
                <span className="helper-text">已选 {selected.length} 条 · 不修改事件复核结论</span>
                <Button
                  variant="primary"
                  type="submit"
                  busy={busy}
                  disabled={
                    !canWrite ||
                    !selected.length ||
                    selected.some((id) => !previous.has(id) && !times[id])
                  }
                >
                  评估选中样本
                </Button>
              </div>
            </>
          )}
          {error && <ErrorBanner message={error} />}
        </form>
      )}
      {result && (
        <>
          <Notice>评估已保存。结果按规则与样本证据生成，尚未代替人工复核。</Notice>
          <RuleResults results={result} />
        </>
      )}
      <div className="scene-history-title">
        <h3>历史评估</h3>
        <span className="helper-text">重复样本不会再次触发</span>
      </div>
      {history.data?.items.length ? (
        <RuleResults results={history.data.items} />
      ) : (
        <Empty title="暂无评估记录" />
      )}
    </Modal>
  );
}
export function RuleResults({ results }: { results: RuleResult[] }) {
  return (
    <div className="table-scroll">
      <table className="data-table scene-results">
        <thead>
          <tr>
            <th>结果</th>
            <th>匹配 / 连续</th>
            <th>持续秒数</th>
            <th>依据</th>
            <th>采样时间</th>
          </tr>
        </thead>
        <tbody>
          {results.map((item, index) => (
            <tr key={`${item.id}-${index}`}>
              <td>
                <strong>{ruleStateLabels[item.state] ?? item.state}</strong>
                <small>
                  规则 v{item.ruleVersion}
                  {item.requiresReview ? ' · 需人工复核' : ''}
                </small>
              </td>
              <td>
                {item.matchedCount} / {item.consecutiveSamples}
              </td>
              <td>{item.observedPresenceSeconds}</td>
              <td className="audit-note">{item.summary}</td>
              <td>{dateTime(item.capturedAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
