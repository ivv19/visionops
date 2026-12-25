import { useState } from 'react';
import { Search } from 'lucide-react';
import type { Incident, List, Site } from '../types';
import { errorMessage, queryString } from '../api';
import { useApi } from '../hooks';
import { ErrorBanner, Loading } from '../components/ui';
import { PageHeader } from '../components/PageHeader';
import { IncidentTable } from '../features/IncidentTable';
import { HistoryPagination, useHistoryPages } from '../components/HistoryPagination';
import { useQueryClient } from '@tanstack/react-query';
export function Incidents({
  sites,
  siteId,
  setSiteId,
  select,
}: {
  sites: Site[];
  siteId: string;
  setSiteId: (id: string) => void;
  select: (id: string) => void;
}) {
  const [status, setStatus] = useState('all');
  const [input, setInput] = useState('');
  const [search, setSearch] = useState('');
  const scope = queryString({ status, siteId, q: search });
  const pages = useHistoryPages(scope);
  const client = useQueryClient();
  const data = useApi<List<Incident>>(
    `/incidents${queryString({ status, siteId, q: search, cursor: pages.cursor })}`,
    15000,
  );
  const refresh = () => {
    pages.reset();
    void client.invalidateQueries({
      predicate: (q) =>
        typeof q.queryKey[0] === 'string' && /^\/incidents(?:\?|$)/.test(q.queryKey[0]),
    });
  };
  return (
    <>
      <PageHeader title="事件中心" description="追踪每一次现场发现，让复核有据可依">
        <select
          className="site-select"
          aria-label="筛选场地"
          value={siteId}
          onChange={(e) => setSiteId(e.target.value)}
        >
          <option value="">全部场地</option>
          {sites.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </PageHeader>
      <section className="panel listing-panel">
        <div className="list-toolbar">
          <div className="tabs" aria-label="事件状态">
            {[
              ['all', '全部事件'],
              ['pending', '待复核'],
              ['confirmed', '已确认'],
              ['dismissed', '已排除'],
            ].map(([key, label]) => (
              <button
                key={key}
                className={status === key ? 'selected' : ''}
                onClick={() => setStatus(key)}
              >
                {label}
              </button>
            ))}
          </div>
          <form
            className="search-field"
            onSubmit={(e) => {
              e.preventDefault();
              setSearch(input.trim());
            }}
          >
            <Search size={17} />
            <input
              placeholder="搜索事件，按 Enter 查询"
              aria-label="搜索事件"
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
                if (!e.target.value) setSearch('');
              }}
            />
          </form>
        </div>
        {data.isLoading ? (
          <Loading />
        ) : data.isError ? (
          <ErrorBanner message={errorMessage(data.error)} retry={refresh} />
        ) : (
          <>
            <IncidentTable incidents={data.data?.items ?? []} select={select} full />
            <HistoryPagination
              label="事件"
              page={pages.page}
              count={data.data?.items.length ?? 0}
              total={data.data?.total ?? 0}
              nextCursor={data.data?.nextCursor}
              busy={data.isFetching}
              previous={pages.previous}
              next={pages.next}
              refresh={refresh}
            />
          </>
        )}
      </section>
    </>
  );
}
