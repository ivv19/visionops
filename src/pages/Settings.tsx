import { Database, LockKeyhole, Network, ShieldCheck } from 'lucide-react';
import type { Audit, List, Session, Settings as SettingsType } from '../types';
import { dateTime, errorMessage } from '../api';
import { useApi } from '../hooks';
import { Button, Empty, ErrorBanner, Loading } from '../components/ui';
import { PageHeader } from '../components/PageHeader';
import { Administration } from '../features/Administration';
type RuntimeStatus = {
  database: string;
  limits?: {
    configuredBackend: string;
    mode: string;
    distributed: boolean;
    degraded: boolean;
    redisAvailable: boolean | null;
    redisReachable: boolean | null;
  };
  worker: {
    status: 'IDLE' | 'ACTIVE' | 'DRAINING' | 'QUARANTINED' | 'OFFLINE';
    heartbeatAgeSeconds: number | null;
    quarantined: boolean;
  };
};
type StorageUsage = {
  quotaBytes: number;
  usedBytes: number;
  reservedBytes: number;
  inventoryComplete: boolean;
};
const storageSize = (bytes: number) =>
  bytes >= 1024 ** 3
    ? `${(bytes / 1024 ** 3).toFixed(2)} GB`
    : `${(bytes / 1024 ** 2).toFixed(1)} MB`;
const limitLabels: Record<string, string> = {
  redis: 'Redis · 跨实例共享',
  memory: '进程内存 · 仅单实例',
  'development-memory': '开发内存 · 仅单实例',
  'memory-fallback': '已降级至本机内存',
  unavailable: '不可用 · 请求受保护',
  'redis-unverified': 'Redis 等待验证',
};
const workerLabels: Record<RuntimeStatus['worker']['status'], string> = {
  IDLE: '未运行',
  ACTIVE: '运行中',
  DRAINING: '正在停止',
  QUARANTINED: '执行已隔离',
  OFFLINE: '执行器离线',
};
const agentLabels: Record<string, string> = {
  rules: '规则推理 · 无外部模型',
  deepseek: 'DeepSeek · 大模型推理',
  openai: 'OpenAI · 大模型推理',
};
const AUDIT_PAGE_SIZE = 10;
export function Settings({ session }: { session: Session }) {
  const [auditPage, setAuditPage] = useState(1);
  const settings = useApi<SettingsType>('/settings');
  const audit = useApi<List<Audit>>('/audit');
  const runtime = useApi<RuntimeStatus>('/operations/status', 10000, session.user.role === 'admin');
  const storage = useApi<StorageUsage>('/storage', 10000);
  const auditItems = audit.data?.items ?? [];
  const auditPageCount = Math.max(1, Math.ceil(auditItems.length / AUDIT_PAGE_SIZE));
  const currentAuditPage = Math.min(auditPage, auditPageCount);
  const auditStart = (currentAuditPage - 1) * AUDIT_PAGE_SIZE;
  const visibleAudit = auditItems.slice(auditStart, auditStart + AUDIT_PAGE_SIZE);
  return (
    <>
      <PageHeader title="设置" description="查看工作空间、服务能力和操作记录" />
      {settings.isLoading ? (
        <Loading />
      ) : settings.isError ? (
        <ErrorBanner message={errorMessage(settings.error)} retry={() => void settings.refetch()} />
      ) : (
        settings.data && (
          <div className="settings-grid">
            <section className="panel settings-panel">
              <h2>
                <ShieldCheck size={20} />
                工作空间
              </h2>
              <dl className="settings-list">
                <div>
                  <dt>当前账号</dt>
                  <dd>{session.user.name}</dd>
                </div>
                <div>
                  <dt>角色</dt>
                  <dd>{session.user.role === 'admin' ? '管理员' : session.user.role}</dd>
                </div>
                <div>
                  <dt>环境</dt>
                  <dd>公开演示 · 当前浏览器</dd>
                </div>
                <div>
                  <dt>图片输入</dt>
                  <dd>仅预置样例</dd>
                </div>
                <div>
                  <dt>队列任务上限</dt>
                  <dd>{settings.data.limits.maxQueuedJobs}</dd>
                </div>
                {storage.data && (
                  <>
                    <div>
                      <dt>工作空间存储用量</dt>
                      <dd>
                        {storageSize(storage.data.usedBytes)} /{' '}
                        {storageSize(storage.data.quotaBytes)}
                      </dd>
                    </div>
                    <div>
                      <dt>任务预留空间</dt>
                      <dd>{storageSize(storage.data.reservedBytes)}</dd>
                    </div>
                    <div>
                      <dt>媒体盘点</dt>
                      <dd>{storage.data.inventoryComplete ? '已完成' : '等待离线盘点'}</dd>
                    </div>
                  </>
                )}
              </dl>
              {storage.isError && (
                <ErrorBanner
                  message="暂时无法读取存储用量。"
                  retry={() => void storage.refetch()}
                />
              )}
              {storage.data && !storage.data.inventoryComplete && (
                <p className="settings-note">
                  存量媒体需要由管理员完成离线盘点，系统据此核对空间配额。
                </p>
              )}
            </section>
            <section className="panel settings-panel">
              <h2>
                <Network size={20} />
                服务能力
              </h2>
              <dl className="settings-list">
                <div>
                  <dt>
                    <Database size={14} />
                    文件存储
                  </dt>
                  <dd>{settings.data.storageBackend}</dd>
                </div>
                <div>
                  <dt>任务队列</dt>
                  <dd>{settings.data.queueBackend}</dd>
                </div>
                <div>
                  <dt>现有检测模型</dt>
                  <dd>样例结果回放</dd>
                </div>
                <div>
                  <dt>Agent 推理方式</dt>
                  <dd>{agentLabels[settings.data.agentProvider] ?? settings.data.agentProvider}</dd>
                </div>
                {session.user.role === 'admin' && (
                  <>
                    <div>
                      <dt>数据库</dt>
                      <dd>
                        {runtime.data?.database === 'postgresql'
                          ? 'PostgreSQL'
                          : runtime.data?.database === 'sqlite'
                            ? 'SQLite'
                            : '等待连接'}
                      </dd>
                    </div>
                    <div>
                      <dt>任务执行器</dt>
                      <dd>
                        {runtime.data
                          ? workerLabels[runtime.data.worker.status]
                          : runtime.isError
                            ? '状态暂不可用'
                            : '正在检查'}
                      </dd>
                    </div>
                    {runtime.data?.worker.heartbeatAgeSeconds != null && (
                      <div>
                        <dt>最近心跳</dt>
                        <dd>{Math.round(runtime.data.worker.heartbeatAgeSeconds)} 秒前</dd>
                      </div>
                    )}
                    {runtime.data?.limits && (
                      <>
                        <div>
                          <dt>请求配额</dt>
                          <dd>{limitLabels[runtime.data.limits.mode] ?? '状态待核验'}</dd>
                        </div>
                        <div>
                          <dt>多实例共享限流</dt>
                          <dd>{runtime.data.limits.distributed ? '已启用' : '未启用'}</dd>
                        </div>
                      </>
                    )}
                  </>
                )}
              </dl>
              {runtime.isError && session.user.role === 'admin' && (
                <ErrorBanner
                  message="暂时无法读取执行状态，现有事件仍可查看和复核。"
                  retry={() => void runtime.refetch()}
                />
              )}
              {runtime.data && runtime.data.worker.status !== 'ACTIVE' && (
                <p className="settings-note">
                  {runtime.data.worker.quarantined
                    ? '执行器正在等待人工核验。确认旧进程已停止后，由管理员恢复执行。'
                    : '新任务会保留在队列中，等待执行器恢复；现有事件仍可复核。'}
                </p>
              )}
              {runtime.data?.limits?.degraded && (
                <p className="settings-note">
                  共享限流处于降级或未确认状态。当前模式：
                  {limitLabels[runtime.data.limits.mode] ?? runtime.data.limits.mode}。
                </p>
              )}
              <div className="settings-note">
                <LockKeyhole size={15} />
                服务运行配置由部署环境管理，此项只读。
              </div>
            </section>
          </div>
        )
      )}
      {session.user.role === 'admin' && !session.demo && (
        <Administration currentUserId={session.user.id} />
      )}
      <section className="panel listing-panel audit-panel">
        <div className="section-title">
          <h2>操作审计</h2>
          <span className="helper-text">最近 100 条以内的业务操作</span>
        </div>
        {audit.isLoading ? (
          <Loading />
        ) : audit.isError ? (
          <ErrorBanner message={errorMessage(audit.error)} />
        ) : !audit.data?.items.length ? (
          <Empty title="暂无操作记录" />
        ) : (
          <>
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>操作</th>
                    <th>执行人</th>
                    <th>时间</th>
                    <th>说明</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleAudit.map((item) => (
                    <tr key={item.id}>
                      <td>{item.action}</td>
                      <td>{item.actor}</td>
                      <td>{dateTime(item.createdAt)}</td>
                      <td className="audit-note">{item.note || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <nav className="audit-pagination" aria-label="审计记录分页">
              <span aria-live="polite">
                显示 {auditStart + 1}–{Math.min(auditStart + AUDIT_PAGE_SIZE, auditItems.length)} /
                最近 {auditItems.length} 条
              </span>
              <Button
                aria-label="审计上一页"
                disabled={currentAuditPage === 1}
                onClick={() => setAuditPage(currentAuditPage - 1)}
              >
                上一页
              </Button>
              <Button
                aria-label="审计下一页"
                disabled={currentAuditPage >= auditPageCount}
                onClick={() => setAuditPage(currentAuditPage + 1)}
              >
                下一页
              </Button>
            </nav>
          </>
        )}
      </section>
    </>
  );
}
import { useState } from 'react';
