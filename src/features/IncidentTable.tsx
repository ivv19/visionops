import { ChevronRight } from 'lucide-react';
import { timeOnly } from '../api';
import type { Incident } from '../types';
import { Empty, Status } from '../components/ui';
export function IncidentTable({
  incidents,
  selected,
  select,
  full = false,
}: {
  incidents: Incident[];
  selected?: string;
  select: (id: string) => void;
  full?: boolean;
}) {
  if (!incidents.length)
    return <Empty title="当前没有匹配的事件" description="调整筛选条件，或新建分析任务。" />;
  return (
    <div className="table-scroll">
      <table className="data-table incident-table">
        <thead>
          <tr>
            <th>事件</th>
            <th>场地</th>
            <th>时间</th>
            <th>状态</th>
            {full && <th>来源</th>}
            <th>
              <span className="sr-only">查看</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {incidents.map((incident) => (
            <tr key={incident.id} className={selected === incident.id ? 'row-selected' : ''}>
              <td>
                <button className="incident-link" onClick={() => select(incident.id)}>
                  <img
                    src={incident.thumbnailUrl || incident.originalUrl}
                    alt=""
                    onError={(e) => {
                      e.currentTarget.style.visibility = 'hidden';
                    }}
                  />
                  <span>{incident.title}</span>
                </button>
              </td>
              <td>{incident.siteName}</td>
              <td className="tabular">{timeOnly(incident.occurredAt)}</td>
              <td>
                <Status status={incident.status} />
              </td>
              {full && (
                <td>
                  <span className="muted">
                    {incident.sourceType === 'demo' ? '演示样例' : '分析结果'}
                  </span>
                </td>
              )}
              <td>
                <button
                  className="icon-button"
                  onClick={() => select(incident.id)}
                  aria-label={`查看${incident.title}`}
                >
                  <ChevronRight size={17} />
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
