import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Plus, ScanLine } from 'lucide-react';
import { dateTime, errorMessage, queryString } from '../api';
import { useApi } from '../hooks';
import type { Incident, List, Site } from '../types';
import { Button, Empty, ErrorBanner, Loading, Modal, Notice } from '../components/ui';
import { PageHeader } from '../components/PageHeader';
import { SceneRuleEditor } from '../features/SceneRuleEditor';
import { SceneRuleEvaluation } from '../features/SceneRuleEvaluation';
import { classOptions, type RuleDefinition, type SceneRule } from '../features/sceneRuleTypes';

export function SceneRules({
  sites,
  siteId,
  setSiteId,
  canWrite,
}: {
  sites: Site[];
  siteId: string;
  setSiteId: (id: string) => void;
  canWrite: boolean;
}) {
  const client = useQueryClient();
  const rules = useApi<List<SceneRule>>(`/scene-rules${queryString({ siteId })}`, 15000);
  const incidents = useApi<List<Incident>>(`/incidents${queryString({ siteId, limit: '100' })}`);
  const [editing, setEditing] = useState<SceneRule | 'new' | null>(null);
  const [evaluating, setEvaluating] = useState<SceneRule | null>(null);
  const [history, setHistory] = useState<SceneRule | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  async function refresh() {
    await client.invalidateQueries({
      predicate: (query) =>
        typeof query.queryKey[0] === 'string' &&
        (query.queryKey[0].startsWith('/scene-rules') || query.queryKey[0] === '/audit'),
    });
  }
  async function conflict(message: string) {
    setEditing(null);
    setEvaluating(null);
    setNotice('');
    setError(`${message}。已刷新规则，请重新核对后操作。`);
    await refresh();
  }
  return (
    <>
      <PageHeader title="场景规则" description="把检测结果与现场条件结合，形成有依据的复核候选">
        <select
          className="site-select"
          aria-label="规则场地"
          value={siteId}
          onChange={(event) => setSiteId(event.target.value)}
        >
          <option value="">全部场地</option>
          {sites.map((site) => (
            <option key={site.id} value={site.id}>
              {site.name}
            </option>
          ))}
        </select>
        <Button
          variant="primary"
          disabled={!canWrite || !sites.length}
          onClick={() => setEditing('new')}
        >
          <Plus size={17} />
          创建规则
        </Button>
      </PageHeader>
      <div className="info-strip">
        <ScanLine size={21} />
        <div>
          <strong>区域、连续样本与冷却条件</strong>
          <p>
            评估使用已保存的真实检测证据与人工声明的采样时间。当前不代表实时摄像头、连续目标跟踪或已确认入侵。
          </p>
        </div>
      </div>
      {notice && <Notice>{notice}</Notice>}
      {error && <ErrorBanner message={error} />}
      <section className="panel listing-panel">
        {rules.isLoading ? (
          <Loading />
        ) : rules.isError ? (
          <ErrorBanner message={errorMessage(rules.error)} retry={() => void rules.refetch()} />
        ) : !rules.data?.items.length ? (
          <Empty
            title="先定义一个具体的现场规则"
            description="例如：装卸区域内出现人员，连续多个样本满足条件后交由值班人员复核。"
            action={
              <Button disabled={!canWrite || !sites.length} onClick={() => setEditing('new')}>
                创建第一条规则
              </Button>
            }
          />
        ) : (
          <div className="table-scroll">
            <table className="data-table scene-rule-table">
              <thead>
                <tr>
                  <th>规则 / 人工来源</th>
                  <th>目标与区域</th>
                  <th>持续条件</th>
                  <th>状态</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {rules.data.items.map((rule) => (
                  <tr key={rule.id}>
                    <td>
                      <strong>{rule.name}</strong>
                      <small>
                        {sites.find((site) => site.id === rule.siteId)?.name ?? rule.siteId} · v
                        {rule.version}
                      </small>
                      <small>{rule.sourceId}</small>
                    </td>
                    <td>
                      {rule.classes
                        .map((value) => classOptions.find(([key]) => key === value)?.[1] ?? value)
                        .join('、')}
                      <small>
                        置信度 ≥ {rule.minConfidence} · {rule.roi.length} 个区域顶点
                      </small>
                    </td>
                    <td>
                      {rule.minSamples} 个样本 / {rule.minPresenceSeconds} 秒
                      <small>
                        间隔 ≤ {rule.maxGapSeconds} 秒 · 冷却 {rule.cooldownSeconds} 秒
                      </small>
                    </td>
                    <td>
                      <span
                        className={`status ${rule.enabled ? 'status-confirmed' : 'status-dismissed'}`}
                      >
                        {rule.enabled ? '已启用' : '已停用'}
                      </span>
                    </td>
                    <td>
                      <div className="release-actions">
                        <button className="text-button" onClick={() => setHistory(rule)}>
                          版本记录
                        </button>
                        <button
                          className="text-button"
                          disabled={!canWrite}
                          onClick={() => setEditing(rule)}
                        >
                          编辑
                        </button>
                        <Button onClick={() => setEvaluating(rule)}>
                          {canWrite ? '采样评估' : '查看评估'}
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {editing && (
        <SceneRuleEditor
          rule={editing === 'new' ? undefined : editing}
          sites={sites}
          incidents={incidents.data?.items ?? []}
          initialSite={siteId}
          onClose={() => setEditing(null)}
          onConflict={conflict}
          onSaved={async () => {
            setEditing(null);
            setError('');
            setNotice('规则版本已保存，评估结果仍需由人员核验。');
            await refresh();
          }}
        />
      )}
      {evaluating && (
        <SceneRuleEvaluation
          rule={evaluating}
          canWrite={canWrite}
          onClose={() => setEvaluating(null)}
          onConflict={conflict}
        />
      )}
      {history && <RevisionHistory rule={history} onClose={() => setHistory(null)} />}
    </>
  );
}
function RevisionHistory({ rule, onClose }: { rule: SceneRule; onClose: () => void }) {
  const data = useApi<
    List<{ version: number; definition: RuleDefinition; definitionHash: string; createdAt: string }>
  >(`/scene-rules/${rule.id}/history`);
  return (
    <Modal title={`${rule.name} · 版本记录`} className="scene-evaluation" onClose={onClose}>
      {data.isLoading ? (
        <Loading />
      ) : data.isError ? (
        <ErrorBanner message={errorMessage(data.error)} retry={() => void data.refetch()} />
      ) : (
        <div className="scene-revisions">
          {data.data?.items.map((item) => (
            <details key={item.version}>
              <summary>
                <strong>
                  v{item.version} · {item.definition.name}
                </strong>
                <span>{dateTime(item.createdAt)}</span>
              </summary>
              <dl className="settings-list">
                <div>
                  <dt>来源标签</dt>
                  <dd>{item.definition.sourceId}</dd>
                </div>
                <div>
                  <dt>目标与置信度</dt>
                  <dd>
                    {item.definition.classes.join(', ')} · {item.definition.minConfidence}
                  </dd>
                </div>
                <div>
                  <dt>连续条件</dt>
                  <dd>
                    {item.definition.minSamples} 样本 / {item.definition.minPresenceSeconds} 秒
                  </dd>
                </div>
                <div>
                  <dt>间隔 / 冷却</dt>
                  <dd>
                    {item.definition.maxGapSeconds} 秒 / {item.definition.cooldownSeconds} 秒
                  </dd>
                </div>
                <div>
                  <dt>ROI 顶点</dt>
                  <dd>{item.definition.roi.map((point) => `(${point.join(', ')})`).join(' → ')}</dd>
                </div>
                <div>
                  <dt>状态</dt>
                  <dd>{item.definition.enabled ? '启用' : '停用'}</dd>
                </div>
              </dl>
              <p className="helper-text release-fingerprint">SHA-256：{item.definitionHash}</p>
            </details>
          ))}
        </div>
      )}
    </Modal>
  );
}
