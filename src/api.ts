let csrfToken = '';
type RequestAdapter = <T>(path: string, options?: RequestInit) => Promise<T>;
let requestAdapter: RequestAdapter | undefined;
export function setRequestAdapter(adapter: RequestAdapter) {
  requestAdapter = adapter;
}
export function setCsrfToken(token: string) {
  csrfToken = token;
}
export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}
function detailMessage(detail: unknown): string {
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail))
    return detail.map((d) => (typeof d?.msg === 'string' ? d.msg : '请求参数有误')).join('；');
  if (detail && typeof detail === 'object') {
    const d = detail as Record<string, unknown>;
    return String(d.message || d.error || '请求未能完成');
  }
  return '请求未能完成，请稍后重试';
}
export async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  if (requestAdapter) return requestAdapter<T>(path, options);
  const method = options.method ?? 'GET';
  const headers = new Headers(options.headers);
  if (options.body && !(options.body instanceof FormData))
    headers.set('Content-Type', 'application/json');
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method) && csrfToken)
    headers.set('X-CSRF-Token', csrfToken);
  let response: Response;
  try {
    response = await fetch(`/api${path}`, { ...options, headers, credentials: 'include' });
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw e;
    throw new ApiError(0, '无法连接服务。请确认后端已启动后重试。');
  }
  if (!response.ok) {
    if (response.status === 401 && !path.startsWith('/auth/'))
      window.dispatchEvent(new Event('visionops:session-expired'));
    let message: string;
    try {
      const data = await response.json();
      message = detailMessage(data.detail ?? data.message);
    } catch {
      message = `服务暂不可用（${response.status}）`;
    }
    throw new ApiError(response.status, message);
  }
  if (response.status === 204) return undefined as T;
  return response.json();
}
export const post = <T>(path: string, body?: unknown, headers?: HeadersInit) =>
  request<T>(path, {
    method: 'POST',
    body: body instanceof FormData ? body : body === undefined ? undefined : JSON.stringify(body),
    headers,
  });
export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : '操作失败，请重试';
}
export function queryString(values: Record<string, string | undefined>) {
  const q = new URLSearchParams();
  Object.entries(values).forEach(([key, value]) => {
    if (value) q.set(key, value);
  });
  return q.size ? `?${q}` : '';
}
export const dateTime = (value: string) =>
  new Intl.DateTimeFormat('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(value));
export const timeOnly = (value: string) =>
  new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false }).format(
    new Date(value),
  );
