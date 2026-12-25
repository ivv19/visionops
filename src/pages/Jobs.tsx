import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowUpRight, Plus, RefreshCw } from 'lucide-react';
import type { Job, List } from '../types';
import { ApiError, dateTime, errorMessage, post, queryString } from '../api';
import { useApi } from '../hooks';
import { Button, Empty, ErrorBanner, Loading, Status } from '../components/ui';
import { PageHeader } from '../components/PageHeader';
import { HistoryPagination, useHistoryPages } from '../components/HistoryPagination';
export function Jobs({
  newTask,
  openIncident,
  highlight,
}: {
  newTask: () => void;
  openIncident: (id: string) => void;
  highlight: string;
}) {
  const client = useQueryClient();
  const [filter, setFilter] = useState('all');
  const pages = useHistoryPages(filter);
  const data = useApi<List<Job>>(
    `/jobs${queryString({ status: filter, cursor: pages.cursor })}`,
    800,
  );
  const [busyId, setBusyId] = useState('');
  const [error, setError] = useState('');
  async function cancel(job: Job) {
    setBusyId(job.id);
    setError('');
    try {
      await post(`/jobs/${job.id}/cancel`, { version: job.version });
    } catch (e) {
      setError(
        e instanceof ApiError && e.status === 409
          ? '任务状态已变化，已刷新列表。请确认最新状态。'
          : errorMessage(e),
      );
    } finally {
      setBusyId('');
      void client.invalidateQueries({
        predicate: (q) =>
          typeof q.queryKey[0] === 'string' && /^\/jobs(?:\?|$)/.test(q.queryKey[0]),
      });
    }
  }
  const jobs = data.data?.items ?? [];
  const refresh = () => {
    pages.reset();
    void client.invalidateQueries({
      predicate: (q) => typeof q.queryKey[0] === 'string' && /^\/jobs(?:\?|$)/.test(q.queryKey[0]),
    });
  };
  return (
    <>
      <PageHeader title="任务中心" description="统一追踪分析进度，结果与执行记录始终可查">
        <Button onClick={refresh}>
          <RefreshCw size={16} />
          刷新
        </Button>
        <Button variant="primary" onClick={newTask}>
          <Plus size={18} />
          回放样例任务
        </Button>
      </PageHeader>
      {error && <ErrorBanner message={error} />}
      <section className="panel listing-panel">
        <div className="list-toolbar">
          <div className="tabs">
            {[
              ['all', '全部任务'],
              ['active', '进行中'],
              ['done', '已完成'],
              ['other', '失败 / 已取消'],
            ].map(([key, label]) => (
              <button
                key={key}
                className={filter === key ? 'selected' : ''}
                onClick={() => setFilter(key)}
              >
                {label}
              </button>
            ))}
          </div>
          <span className="helper-text">浏览器内回放任务进度</span>
        </div>
        {data.isLoading ? (
          <Loading />
        ) : data.isError ? (
          <ErrorBanner message={errorMessage(data.error)} retry={() => void data.refetch()} />
        ) : !jobs.length ? (
          <Empty
            title="当前页没有符合条件的任务"
            description="可切换筛选条件或刷新至首页查看最新任务。"
            action={<Button onClick={newTask}>回放样例任务</Button>}
          />
        ) : (
          <div className="table-scroll">
            <table className="data-table jobs-table">
              <thead>
                <tr>
                  <th>任务</th>
                  <th>状态与进度</th>
                  <th>创建时间</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {jobs.map((job) => (
                  <tr key={job.id} className={highlight === job.id ? 'row-selected' : ''}>
                    <td>
                      <strong>{job.title}</strong>
                      <small className="cell-caption">
                        样例巡检回放{' '}
                        · {job.id.slice(0, 8)}
                      </small>
                      {job.error && <p className="job-error">{job.error}</p>}
                    </td>
                    <td>
                      <div className="job-status">
                        <Status status={job.status} />
                        <small>{job.progress}%</small>
                      </div>
                      <progress value={job.progress} max={100} aria-label={`${job.title}进度`} />
                      <small className="cell-caption">{job.stage}</small>
                    </td>
                    <td className="tabular">{dateTime(job.createdAt)}</td>
                    <td>
                      {job.incidentId ? (
                        <button
                          className="text-button"
                          onClick={() => openIncident(job.incidentId!)}
                        >
                          查看结果
                          <ArrowUpRight size={14} />
                        </button>
                      ) : ['QUEUED', 'RUNNING'].includes(job.status) ? (
                        <Button busy={busyId === job.id} onClick={() => void cancel(job)}>
                          取消任务
                        </Button>
                      ) : (
                        <span className="muted">
                          {job.status === 'CANCEL_REQUESTED' ? '等待执行进程停止' : '—'}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {!data.isLoading && !data.isError && (
          <HistoryPagination
            label="任务"
            page={pages.page}
            count={jobs.length}
            total={data.data?.total ?? 0}
            nextCursor={data.data?.nextCursor}
            busy={data.isFetching}
            previous={pages.previous}
            next={pages.next}
            refresh={refresh}
          />
        )}
      </section>
    </>
  );
}
