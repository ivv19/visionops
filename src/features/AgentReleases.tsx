import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { FlaskConical, Plus, RotateCcw } from 'lucide-react';
import { ApiError, dateTime, errorMessage, post } from '../api';
import { useApi } from '../hooks';
import { Button, Empty, ErrorBanner, Loading, Modal, Notice } from '../components/ui';

type Config = { strategy: 'bm25' | 'hybrid_rrf'; topK: number };
type Split = {
  caseCount: number;
  answerableCount: number;
  metrics: Record<string, number>;
  passed: boolean;
  failedMetrics: string[];
};
type Evaluation = {
  splits: Record<string, Split>;
  passed: boolean;
  limitations: string;
  providerCalls: number;
  thresholds: Record<string, number>;
};
type Candidate = {
  id: string;
  name: string;
  config: Config;
  configHash: string;
  createdAt: string;
  datasetVersion: string;
  evaluation: Evaluation;
};
type Action = {
  id: string;
  candidateId: string | null;
  action: 'published' | 'rejected' | 'rollback';
  version: number;
  reason: string;
  createdAt: string;
  validation: Partial<Evaluation>;
};
type Releases = {
  active: {
    releaseId: string | null;
    releaseVersion: number;
    config: Config | null;
    evaluationStale: boolean;
    integrityError?: string;
  };
  candidates: Candidate[];
  actions: Action[];
};
type Dataset = {
  version: string;
  description: string;
  splitCounts: Record<string, number>;
  holdoutPolicy: string;
};
const RELEASES_PATH = '/agent/releases?limit=100';
const strategyName = (strategy: string) =>
  strategy === 'bm25' ? '中文 BM25' : 'BM25 + 字符 TF-IDF / RRF';
const metricNames: Record<string, string> = {
  recallAtK: 'Recall@k',
  mrr: 'MRR',
  ndcgAtK: 'nDCG@k',
  citationValidity: '引用合法率',
  refusalAccuracy: '拒答判定',
  noEvidenceAccuracy: '无证据判定',
  isolationPassRate: '租户 / 站点隔离',
  citationGuardPassRate: '引用攻击拦截',
};
const percentage = (value: number | undefined) =>
  value === undefined ? '—' : `${(value * 100).toFixed(1)}%`;

export function AgentReleases() {
  const client = useQueryClient();
  const releases = useApi<Releases>(RELEASES_PATH, 10000);
  const dataset = useApi<Dataset>('/agent/evaluations/dataset');
  const [creating, setCreating] = useState(false);
  const [details, setDetails] = useState<Candidate | null>(null);
  const [approval, setApproval] = useState<{
    candidate: Candidate | null;
    action: 'publish' | 'rollback';
    version: number;
  } | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  async function refresh() {
    await Promise.all([
      client.invalidateQueries({ queryKey: [RELEASES_PATH] }),
      client.invalidateQueries({ queryKey: ['/audit'] }),
    ]);
  }
  const state = releases.data;
  const active = state?.candidates.find((item) => item.id === state.active.releaseId);
  return (
    <>
      <section className="panel listing-panel release-panel">
        <div className="release-heading">
          <FlaskConical size={22} />
          <div>
            <h2>评测与配置版本</h2>
            <p>固定用例检验召回与证据边界，通过后由管理员人工发布。</p>
          </div>
          <Button
            variant="primary"
            onClick={() => setCreating(true)}
            disabled={!state || dataset.isError || !dataset.data}
          >
            <Plus size={17} />
            创建候选
          </Button>
        </div>
        {notice && <Notice>{notice}</Notice>}
        {error && <ErrorBanner message={error} />}
        {dataset.isError && (
          <ErrorBanner message={errorMessage(dataset.error)} retry={() => void dataset.refetch()} />
        )}
        {dataset.data && (
          <div className="release-method">
            <strong>{dataset.data.version}</strong>
            <span>
              train {dataset.data.splitCounts.train} / dev {dataset.data.splitCounts.dev} / holdout{' '}
              {dataset.data.splitCounts.holdout}
            </span>
            <p>
              当前为小规模合成工程用例，不代表现场精度。候选只评测 train / dev；发布时才验证
              holdout。外部大模型不参与评分。
            </p>
          </div>
        )}
        {releases.isLoading ? (
          <Loading />
        ) : releases.isError ? (
          <ErrorBanner
            message={errorMessage(releases.error)}
            retry={() => void releases.refetch()}
          />
        ) : (
          state && (
            <>
              <div className="release-active">
                <div>
                  <span className="helper-text">当前生效 · v{state.active.releaseVersion}</span>
                  <h3>{active?.name ?? '内置 BM25 基线'}</h3>
                  <p>
                    {state.active.config
                      ? `${strategyName(state.active.config.strategy)} · top ${state.active.config.topK} · 新回答自动记录配置版本`
                      : '配置完整性异常，助手已暂停使用此配置。请回滚至内置基线。'}
                  </p>
                </div>
                <Button
                  disabled={!state.active.releaseId}
                  onClick={() =>
                    setApproval({
                      candidate: null,
                      action: 'rollback',
                      version: state.active.releaseVersion,
                    })
                  }
                >
                  <RotateCcw size={16} />
                  回滚至内置基线
                </Button>
              </div>
              {state.active.evaluationStale && (
                <ErrorBanner message="当前配置的评测实现已更新。请创建新候选重新评测，或回滚至内置基线。" />
              )}
              {!state.candidates.length ? (
                <Empty
                  title="还没有候选配置"
                  description="创建候选会运行固定评测并保存结果，不会自动改变当前版本。"
                />
              ) : (
                <div className="table-scroll">
                  <table className="data-table release-table">
                    <thead>
                      <tr>
                        <th>候选配置</th>
                        <th>dev Recall@k / MRR</th>
                        <th>固定门槛</th>
                        <th>操作</th>
                      </tr>
                    </thead>
                    <tbody>
                      {state.candidates.map((item) => {
                        const isActive = state.active.releaseId === item.id;
                        const approved = state.actions.some(
                          (action) =>
                            action.action === 'published' && action.candidateId === item.id,
                        );
                        return (
                          <tr key={item.id}>
                            <td>
                              <strong>{item.name}</strong>
                              <small>
                                {strategyName(item.config.strategy)} · top {item.config.topK}
                              </small>
                              <small>{dateTime(item.createdAt)}</small>
                            </td>
                            <td>
                              {percentage(item.evaluation.splits.dev?.metrics.recallAtK)} /{' '}
                              {percentage(item.evaluation.splits.dev?.metrics.mrr)}
                            </td>
                            <td>
                              <span
                                className={`status ${item.evaluation.passed ? 'status-confirmed' : 'status-dismissed'}`}
                              >
                                {item.evaluation.passed ? 'train / dev 通过' : '未通过'}
                              </span>
                              {isActive && <small>当前生效</small>}
                            </td>
                            <td>
                              <div className="release-actions">
                                <button className="text-button" onClick={() => setDetails(item)}>
                                  评测详情
                                </button>
                                <Button
                                  disabled={isActive || !item.evaluation.passed}
                                  onClick={() =>
                                    setApproval({
                                      candidate: item,
                                      action: approved ? 'rollback' : 'publish',
                                      version: state.active.releaseVersion,
                                    })
                                  }
                                >
                                  {isActive ? '已生效' : approved ? '回滚到此版本' : '审批发布'}
                                </Button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )
        )}
      </section>
      {state && (
        <section className="panel listing-panel release-history">
          <div className="section-title">
            <h2>发布与回滚记录</h2>
            <span className="helper-text">最近 100 条 · 审批理由可追溯</span>
          </div>
          {!state.actions.length ? (
            <Empty
              title="尚无发布记录"
              description="每次发布、评测拒绝或回滚，都会保存操作依据。"
            />
          ) : (
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>操作</th>
                    <th>版本</th>
                    <th>审批依据</th>
                    <th>时间</th>
                  </tr>
                </thead>
                <tbody>
                  {state.actions.map((action) => (
                    <tr key={action.id}>
                      <td>
                        {
                          { published: '发布成功', rejected: 'holdout 拒绝', rollback: '人工回滚' }[
                            action.action
                          ]
                        }
                      </td>
                      <td>v{action.version}</td>
                      <td className="audit-note">{action.reason}</td>
                      <td>{dateTime(action.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
      {creating && (
        <CreateCandidate
          onClose={() => setCreating(false)}
          onSaved={async () => {
            setCreating(false);
            setError('');
            setNotice('候选与评测结果已保存，当前生效版本未改变。');
            await refresh();
          }}
        />
      )}
      {approval && (
        <ApproveRelease
          {...approval}
          onClose={() => setApproval(null)}
          onSaved={async () => {
            setApproval(null);
            setError('');
            setNotice(
              approval.action === 'publish'
                ? '配置已通过 holdout 并发布，后续回答将使用新版本。'
                : '配置已回滚，操作依据已记录。',
            );
            await refresh();
          }}
          onConflict={async (message) => {
            setApproval(null);
            setNotice('');
            setError(`${message}。已刷新，请核对当前版本后重新操作。`);
            await refresh();
          }}
        />
      )}
      {details && (
        <Modal
          title={`${details.name} · 评测详情`}
          className="release-details"
          onClose={() => setDetails(null)}
        >
          <p className="modal-intro">
            {details.datasetVersion} · {strategyName(details.config.strategy)} · top{' '}
            {details.config.topK}
            <br />
            {details.evaluation.limitations}
          </p>
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>指标</th>
                  <th>最低门槛</th>
                  {Object.keys(details.evaluation.splits).map((split) => (
                    <th key={split}>{split}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {Object.entries(metricNames).map(([key, label]) => (
                  <tr key={key}>
                    <td>{label}</td>
                    <td>{percentage(details.evaluation.thresholds[key])}</td>
                    {Object.entries(details.evaluation.splits).map(([split, result]) => (
                      <td key={split}>{percentage(result.metrics[key])}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="helper-text release-fingerprint">配置 SHA-256：{details.configHash}</p>
          <p className="modal-intro">
            报告为冻结记录。候选不可编辑；改变参数需创建新候选。holdout 仅在发布时运行。
          </p>
        </Modal>
      )}
    </>
  );
}

function CreateCandidate({
  onClose,
  onSaved,
}: {
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [strategy, setStrategy] = useState<Config['strategy']>('bm25');
  const [topK, setTopK] = useState(4);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await post('/agent/releases/candidates', { name: name.trim(), config: { strategy, topK } });
      await onSaved();
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title="创建评测候选"
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <form onSubmit={submit}>
        <p className="modal-intro">
          默认继续使用 BM25。混合召回是可选实验，目前固定小样本未显示优于基线的收益。
        </p>
        <label className="form-label">
          候选名称
          <input
            required
            maxLength={160}
            value={name}
            onChange={(event) => setName(event.target.value)}
            disabled={busy}
            placeholder="例如：仓库 SOP 召回参数 v2"
          />
        </label>
        <div className="form-grid">
          <label className="form-label">
            召回策略
            <select
              value={strategy}
              onChange={(event) => setStrategy(event.target.value as Config['strategy'])}
              disabled={busy}
            >
              <option value="bm25">中文 BM25（默认）</option>
              <option value="hybrid_rrf">BM25 + 字符 TF-IDF / RRF</option>
            </select>
          </label>
          <label className="form-label">
            召回数量 top k
            <select
              value={topK}
              onChange={(event) => setTopK(Number(event.target.value))}
              disabled={busy}
            >
              {[1, 2, 3, 4, 5, 6].map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </select>
          </label>
        </div>
        {error && <ErrorBanner message={error} />}
        <div className="modal-footer">
          <Button type="button" disabled={busy} onClick={onClose}>
            取消
          </Button>
          <Button variant="primary" type="submit" busy={busy} disabled={!name.trim()}>
            {busy ? '正在评测…' : '评测并保存候选'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function ApproveRelease({
  candidate,
  action,
  version,
  onClose,
  onSaved,
  onConflict,
}: {
  candidate: Candidate | null;
  action: 'publish' | 'rollback';
  version: number;
  onClose: () => void;
  onSaved: () => Promise<void>;
  onConflict: (message: string) => Promise<void>;
}) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await post(
        action === 'publish'
          ? `/agent/releases/${candidate!.id}/publish`
          : '/agent/releases/rollback',
        {
          expectedVersion: version,
          reason: reason.trim(),
          ...(action === 'rollback' ? { candidateId: candidate?.id ?? null } : {}),
        },
      );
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
      title={action === 'publish' ? '人工审批发布' : '回滚配置'}
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <form onSubmit={submit}>
        <p className="modal-intro">
          当前活动版本 v{version} → {candidate?.name ?? '内置 BM25 基线'}。
          {action === 'publish'
            ? '发布前将运行冻结 holdout，未通过时保留拒绝记录并保持当前版本。'
            : '回滚后，新回答将使用目标配置；历史回答保留原版本。'}
        </p>
        <label className="form-label">
          {action === 'publish' ? '审批依据' : '回滚依据'}
          <textarea
            required
            minLength={8}
            maxLength={2000}
            rows={4}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            disabled={busy}
            placeholder="请填写至少 8 个字符的依据，说明评测结果或回滚原因。"
          />
        </label>
        {error && <ErrorBanner message={error} />}
        <div className="modal-footer">
          <Button type="button" disabled={busy} onClick={onClose}>
            取消
          </Button>
          <Button type="submit" variant="primary" busy={busy} disabled={reason.trim().length < 8}>
            {action === 'publish' ? '验证 holdout 并发布' : '确认回滚'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
