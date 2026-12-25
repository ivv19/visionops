import { useEffect } from 'react';
import { ChevronRight, Play } from 'lucide-react';
import type { Incident, List, Site } from '../types';
import { errorMessage, queryString } from '../api';
import { useApi } from '../hooks';
import { Button, Empty, ErrorBanner, Loading } from '../components/ui';
import { EvidenceViewer } from '../features/EvidenceViewer';
import { AgentPanel } from '../features/AgentPanel';
import { IncidentTable } from '../features/IncidentTable';
import { focusSection, ReviewGuide } from '../features/ReviewGuide';
export function Workbench({
  siteId,
  setSiteId,
  sites,
  selectedId,
  select,
  newTask,
  allEvents,
  canReview,
}: {
  siteId: string;
  setSiteId: (id: string) => void;
  sites: Site[];
  selectedId: string;
  select: (id: string) => void;
  newTask: (source?: Incident) => void;
  allEvents: () => void;
  canReview: boolean;
}) {
  const incidents = useApi<List<Incident>>(
    `/incidents${queryString({ siteId, status: 'all' })}`,
    15000,
  );
  const selectedQuery = useApi<Incident>(`/incidents/${selectedId}`, 15000, Boolean(selectedId));
  const list = incidents.data?.items ?? [];
  const selected = selectedId
    ? selectedQuery.data?.id === selectedId
      ? selectedQuery.data
      : list.find((item) => item.id === selectedId)
    : (list.find((item) => item.status === 'pending') ?? list[0]);
  useEffect(() => {
    // Preserve the evidence being reviewed when incoming events reorder the list.
    if (!selectedId && selected) select(selected.id);
  }, [selectedId, selected, select]);
  const pending = list.filter((i) => i.status === 'pending');
  function selectExample(id: string) {
    if (selected?.id === id) return;
    if (siteId) setSiteId('');
    select(id);
  }
  const next = pending.find((incident) => incident.id !== selected?.id);
  return (
    <div className="review-workspace">
      <ReviewGuide selectedId={selected?.id} onSelect={selectExample} ready={Boolean(selected)} />
      {selectedId && !selected ? (
        selectedQuery.isError ? (
          <ErrorBanner
            message={errorMessage(selectedQuery.error)}
            retry={() => void selectedQuery.refetch()}
          />
        ) : (
          <Loading label="正在加载选中的事件…" />
        )
      ) : selected ? (
        <>
          <div className="workbench-grid">
            <div className="workbench-main panel" id="review-evidence" tabIndex={-1}>
              <EvidenceViewer
                key={selected.id}
                incident={selected}
                afterHeading={
                  canReview && <Button className="review-mobile-jump" variant="primary" onClick={() => focusSection('review-decision')}>
                    去填写结论
                  </Button>
                }
              />
            </div>
            <AgentPanel
              key={selected.id}
              incident={selected}
              canReview={canReview}
              onNext={next ? () => {
                select(next.id);
                focusSection('review-evidence');
              } : undefined}
            />
          </div>
          <section className="review-replay panel" aria-labelledby="review-replay-title">
            <div>
              <h2 id="review-replay-title">任务回放</h2>
              <p>用当前案例生成一条独立的待复核事件。</p>
            </div>
            <Button onClick={() => newTask(selected)}><Play size={16} aria-hidden="true" />回放样例任务</Button>
          </section>
        </>
      ) : incidents.isLoading ? (
        <Loading />
      ) : incidents.isError ? (
        <ErrorBanner message={errorMessage(incidents.error)} retry={() => void incidents.refetch()} />
      ) : (
        <div className="panel">
          <Empty title="这个场地暂无样例事件" description="选一个其他案例，或筛选全部场地。" />
        </div>
      )}
      <section className="review-queue panel" aria-labelledby="review-queue-title">
            <div className="section-title">
              <h2 id="review-queue-title">
                待复核事件 <span className="count">{pending.length}</span>
              </h2>
              <div className="review-queue-actions">
                <select
                  className="site-select"
                  aria-label="筛选场地"
                  value={siteId}
                  onChange={(e) => setSiteId(e.target.value)}
                >
                  <option value="">全部场地</option>
                  {sites.map((site) => <option key={site.id} value={site.id}>{site.name}</option>)}
                </select>
                <button className="text-button" onClick={allEvents}>
                  查看全部 <ChevronRight size={15} aria-hidden="true" />
                </button>
              </div>
            </div>
            {!incidents.isLoading && !incidents.isError && <IncidentTable
              incidents={pending.slice(0, 5)}
              selected={selected?.id}
              select={(id) => {
                select(id);
                requestAnimationFrame(() => focusSection('review-evidence'));
              }}
            />}
      </section>
    </div>
  );
}
