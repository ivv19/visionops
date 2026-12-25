// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, post, request, setCsrfToken } from './api';
afterEach(() => {
  vi.unstubAllGlobals();
  setCsrfToken('');
});
describe('authenticated API transport', () => {
  it('sends credentials and CSRF for writes but never stores session secrets', async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 200 }));
    vi.stubGlobal('fetch', fetcher);
    setCsrfToken('session-csrf');
    await post('/incidents/one/review', { decision: 'confirmed', version: 2 });
    const [path, init] = fetcher.mock.calls[0];
    expect(path).toBe('/api/incidents/one/review');
    expect(init.credentials).toBe('include');
    expect(init.headers.get('X-CSRF-Token')).toBe('session-csrf');
    expect(JSON.parse(init.body)).toEqual({ decision: 'confirmed', version: 2 });
    expect(localStorage.length).toBe(0);
  });
  it('preserves FormData boundary and stable task idempotency key', async () => {
    const fetcher = vi.fn().mockImplementation(() => Promise.resolve(new Response('{}')));
    vi.stubGlobal('fetch', fetcher);
    const form = new FormData();
    form.append('file', new File(['png'], 'image.png'));
    await post('/assets', form);
    expect(fetcher.mock.calls[0][1].headers.has('Content-Type')).toBe(false);
    await post('/jobs', { assetId: 'asset' }, { 'Idempotency-Key': 'operation-1' });
    expect(fetcher.mock.calls[1][1].headers.get('Idempotency-Key')).toBe('operation-1');
  });
  it('preserves conflict status rather than treating it as success', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          new Response(JSON.stringify({ detail: 'version conflict' }), { status: 409 }),
        ),
    );
    await expect(post('/incidents/one/review', { version: 1 })).rejects.toMatchObject({
      status: 409,
      message: 'version conflict',
    });
  });
  it('invalidates an expired protected session without treating a failed login as expiration', async () => {
    const listener = vi.fn();
    window.addEventListener('visionops:session-expired', listener);
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockImplementation(() =>
          Promise.resolve(new Response(JSON.stringify({ detail: 'expired' }), { status: 401 })),
        ),
    );
    await expect(request('/incidents')).rejects.toMatchObject({ status: 401 });
    expect(listener).toHaveBeenCalledTimes(1);
    await expect(
      post('/auth/login', { username: 'user', password: 'invalid' }),
    ).rejects.toMatchObject({
      status: 401,
    });
    expect(listener).toHaveBeenCalledTimes(1);
    window.removeEventListener('visionops:session-expired', listener);
  });
  it('handles network and malformed error bodies without exposing internals', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')));
    await expect(request('/health')).rejects.toBeInstanceOf(ApiError);
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('<html>secret stack</html>', { status: 500 })),
    );
    await expect(request('/health')).rejects.toMatchObject({ message: '服务暂不可用（500）' });
  });
});
