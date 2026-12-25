import { useState } from 'react';
import { Button } from './ui';

export function useHistoryPages(scope: string) {
  const [state, setState] = useState({ scope, cursors: [''] });
  if (state.scope !== scope) setState({ scope, cursors: [''] });
  // Derive the first page synchronously when a filter changes, so a cursor
  // belonging to the previous query is never sent with the new filters.
  const cursors = state.scope === scope ? state.cursors : [''];
  return {
    cursor: cursors[cursors.length - 1],
    page: cursors.length,
    reset: () => setState({ scope, cursors: [''] }),
    previous: () => setState({ scope, cursors: cursors.length > 1 ? cursors.slice(0, -1) : [''] }),
    next: (cursor: string) => setState({ scope, cursors: [...cursors, cursor] }),
  };
}

export function HistoryPagination({
  label,
  page,
  count,
  total,
  nextCursor,
  busy,
  previous,
  next,
  refresh,
}: {
  label: string;
  page: number;
  count: number;
  total: number;
  nextCursor?: string | null;
  busy: boolean;
  previous: () => void;
  next: (cursor: string) => void;
  refresh: () => void;
}) {
  return (
    <nav className="table-footer history-pagination" aria-label={`${label}分页`}>
      <span aria-live="polite">
        第 {page} 页 · 本页 {count} 条 · 共 {total} 条
      </span>
      <div className="history-pagination-actions">
        <Button disabled={busy} onClick={refresh}>
          刷新至首页
        </Button>
        <Button aria-label={`${label}上一页`} disabled={busy || page <= 1} onClick={previous}>
          上一页
        </Button>
        <Button
          aria-label={`${label}下一页`}
          disabled={busy || !nextCursor}
          onClick={() => nextCursor && next(nextCursor)}
        >
          下一页
        </Button>
      </div>
    </nav>
  );
}
