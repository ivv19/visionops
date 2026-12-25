import { useState } from 'react';
import { ExternalLink, FlaskConical, Plus } from 'lucide-react';
import type { Asset, List } from '../types';
import { dateTime, errorMessage, queryString } from '../api';
import { useApi } from '../hooks';
import { Button, Empty, ErrorBanner, Loading } from '../components/ui';
import { PageHeader } from '../components/PageHeader';
import { HistoryPagination, useHistoryPages } from '../components/HistoryPagination';
import { useQueryClient } from '@tanstack/react-query';
export function Assets({ newTask }: { newTask: () => void }) {
  const [tab, setTab] = useState('assets');
  const pages = useHistoryPages('assets');
  const client = useQueryClient();
  const assets = useApi<List<Asset>>(`/assets${queryString({ cursor: pages.cursor })}`);
  const experiments = useApi<List<never>>('/experiments');
  const query = tab === 'assets' ? assets : experiments;
  const refresh = () => {
    pages.reset();
    void client.invalidateQueries({
      predicate: (q) =>
        typeof q.queryKey[0] === 'string' && /^\/assets(?:\?|$)/.test(q.queryKey[0]),
    });
  };
  return (
    <>
      <PageHeader title="数据与实验" description="浏览公开演示使用的合成素材">
        <Button variant="primary" onClick={newTask}>
          <Plus size={18} />
          回放样例任务
        </Button>
      </PageHeader>
      <section className="panel listing-panel">
        <div className="list-toolbar">
          <div className="tabs">
            <button onClick={() => setTab('assets')} className={tab === 'assets' ? 'selected' : ''}>
              样例素材
            </button>
            <button
              onClick={() => setTab('experiments')}
              className={tab === 'experiments' ? 'selected' : ''}
            >
              实验记录
            </button>
          </div>
          <span className="helper-text">素材为合成图片</span>
        </div>
        {query.isLoading ? (
          <Loading />
        ) : query.isError ? (
          <ErrorBanner
            message={errorMessage(query.error)}
            retry={tab === 'assets' ? refresh : () => void query.refetch()}
          />
        ) : tab === 'experiments' ? (
          <div className="experiment-empty">
            <FlaskConical size={36} />
            <h2>让每一次改进都有证据</h2>
            <p>独立评测集和实验执行器尚未接入。当前不生成实验指标，也不启动训练。</p>
            <div className="experiment-steps">
              <span>收集现场样本</span>
              <span>人工标注与划分</span>
              <span>对照评测</span>
            </div>
          </div>
        ) : !assets.data?.items.length ? (
          <Empty
            title="暂无可显示的样例素材"
            action={<Button onClick={newTask}>回放样例任务</Button>}
          />
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>文件</th>
                  <th>格式</th>
                  <th>大小</th>
                  <th>样例时间</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {assets.data.items.map((asset) => (
                  <tr key={asset.id}>
                    <td>
                      <div className="asset-name">
                        <img src={asset.originalUrl} alt="" />
                        <strong>{asset.name}</strong>
                      </div>
                    </td>
                    <td>{asset.mimeType}</td>
                    <td>{(asset.size / 1024 / 1024).toFixed(2)} MB</td>
                    <td>{dateTime(asset.createdAt)}</td>
                    <td>
                      <a
                        className="text-button"
                        href={asset.originalUrl}
                        target="_blank"
                        rel="noreferrer"
                      >
                        查看原图
                        <ExternalLink size={14} />
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {tab === 'assets' && !assets.isLoading && !assets.isError && (
          <HistoryPagination
            label="素材"
            page={pages.page}
            count={assets.data?.items.length ?? 0}
            total={assets.data?.total ?? 0}
            nextCursor={assets.data?.nextCursor}
            busy={assets.isFetching}
            previous={pages.previous}
            next={pages.next}
            refresh={refresh}
          />
        )}
      </section>
    </>
  );
}
