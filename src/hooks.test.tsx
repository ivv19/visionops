// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { useEvents } from './hooks';
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
it('coalesces replayed SSE events and closes the stream on unmount', () => {
  vi.useFakeTimers();
  const streams: FakeEventSource[] = [];
  class FakeEventSource extends EventTarget {
    onopen: (() => void) | null = null;
    onerror: (() => void) | null = null;
    onmessage: (() => void) | null = null;
    close = vi.fn();
    constructor() {
      super();
      streams.push(this);
    }
  }
  vi.stubGlobal('EventSource', FakeEventSource);
  const client = new QueryClient();
  const invalidate = vi.spyOn(client, 'invalidateQueries');
  const { unmount, result } = renderHook(() => useEvents(true), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
  act(() => {
    streams[0].onopen?.();
    for (let i = 0; i < 100; i++) streams[0].onmessage?.();
  });
  expect(result.current).toBe(true);
  expect(invalidate).not.toHaveBeenCalled();
  act(() => vi.advanceTimersByTime(150));
  expect(invalidate).toHaveBeenCalledTimes(1);
  unmount();
  expect(streams[0].close).toHaveBeenCalledTimes(1);
});
