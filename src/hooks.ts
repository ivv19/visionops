import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { request } from './api';
export function useApi<T>(path: string, poll?: number, enabled = true) {
  return useQuery<T>({
    queryKey: [path],
    queryFn: ({ signal }) => request<T>(path, { signal }),
    refetchInterval: poll,
    retry: 1,
    enabled,
  });
}
export function useEvents(enabled: boolean) {
  const client = useQueryClient();
  const [connected, setConnected] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    const stream = new EventSource('/api/events/stream', { withCredentials: true });
    let refreshTimer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      // Replayed SSE batches may contain many historical events; refresh once per burst.
      if (refreshTimer !== undefined) return;
      refreshTimer = setTimeout(() => {
        refreshTimer = undefined;
        void client.invalidateQueries({
          predicate: (q) =>
            typeof q.queryKey[0] === 'string' && /^\/(jobs|incidents)/.test(q.queryKey[0]),
        });
      }, 150);
    };
    stream.onopen = () => {
      setConnected(true);
      refresh();
    };
    stream.onerror = () => setConnected(false);
    stream.onmessage = refresh;
    stream.addEventListener('job.updated', refresh);
    stream.addEventListener('incident.updated', refresh);
    return () => {
      stream.close();
      clearTimeout(refreshTimer);
      setConnected(false);
    };
  }, [client, enabled]);
  return connected;
}
