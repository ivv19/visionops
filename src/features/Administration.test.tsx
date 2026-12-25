// @vitest-environment jsdom
// @vitest-environment-options {"url":"https://localhost/"}
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Administration } from './Administration';
import { setCsrfToken } from '../api';

const account = {
  id: 'member',
  username: 'warehouse-member',
  name: '仓库成员',
  role: 'operator',
  enabled: true,
  managed: true,
  etag: 'reviewed-etag',
};
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });
function server(mutation?: (path: string, options: RequestInit) => Response) {
  const fetcher = vi.fn(async (path: string, options: RequestInit = {}) => {
    if (options.method === 'POST')
      return mutation?.(path, options) ?? json({ user: account, revokedSessions: 2 });
    if (path.startsWith('/api/admin/users?'))
      return json({ items: [account], total: 1, limits: { usersPerTenant: 5000 } });
    if (path === '/api/admin/sites')
      return json({ items: [{ id: 'site', name: '西侧仓库' }], total: 1 });
    return json({ items: [] });
  });
  vi.stubGlobal('fetch', fetcher);
  return fetcher;
}
async function mount(currentUserId = 'admin') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  render(
    <QueryClientProvider client={client}>
      <Administration currentUserId={currentUserId} />
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole('button', { name: '打开管理' }));
  await screen.findByText('warehouse-member');
  return client;
}
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  setCsrfToken('test-csrf');
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  setCsrfToken('');
});

it('creates a member using an explicit password, CSRF and real API without caching credentials', async () => {
  const fetcher = server();
  const client = await mount();
  fireEvent.click(screen.getByRole('button', { name: '添加账号' }));
  const browserPattern = new RegExp(
    `^(?:${screen.getByLabelText('登录账号').getAttribute('pattern')})$`,
    'v',
  );
  expect(browserPattern.test('new-member')).toBe(true);
  expect(browserPattern.test('new member')).toBe(false);
  fireEvent.change(screen.getByLabelText('登录账号'), { target: { value: 'new-member' } });
  fireEvent.change(screen.getByLabelText('成员姓名'), { target: { value: '新成员' } });
  fireEvent.change(screen.getByLabelText('成员角色'), { target: { value: 'viewer' } });
  fireEvent.change(screen.getByLabelText('初始密码'), {
    target: { value: 'fixture-password-1234' },
  });
  fireEvent.click(screen.getByRole('button', { name: '创建账号' }));
  await screen.findByText('账号已创建。请通过合适的渠道向成员交付初始凭据。');
  const call = fetcher.mock.calls.find(([path]) => path === '/api/admin/users')!;
  expect(JSON.parse(call[1]!.body as string)).toEqual({
    username: 'new-member',
    name: '新成员',
    role: 'viewer',
    password: 'fixture-password-1234',
  });
  expect(new Headers(call[1]!.headers).get('X-CSRF-Token')).toBe('test-csrf');
  expect(
    JSON.stringify(
      client
        .getQueryCache()
        .getAll()
        .map((query) => query.state.data),
    ),
  ).not.toContain('fixture-password');
  expect(screen.queryByLabelText('初始密码')).toBeNull();
});

it('retains duplicate-username input with an error and clears the entered password', async () => {
  server(() => json({ detail: '登录账号已存在' }, 409));
  await mount();
  fireEvent.click(screen.getByRole('button', { name: '添加账号' }));
  fireEvent.change(screen.getByLabelText('登录账号'), { target: { value: 'existing-member' } });
  fireEvent.change(screen.getByLabelText('成员姓名'), { target: { value: '新成员' } });
  fireEvent.change(screen.getByLabelText('初始密码'), {
    target: { value: 'fixture-password-1234' },
  });
  fireEvent.click(screen.getByRole('button', { name: '创建账号' }));
  await screen.findByText('登录账号已存在');
  expect(screen.getByLabelText('登录账号')).toHaveProperty('value', 'existing-member');
  expect(screen.getByLabelText('初始密码')).toHaveProperty('value', '');
  expect(screen.queryByText('账号已创建。请通过合适的渠道向成员交付初始凭据。')).toBeNull();
});

it('uses captured account etag and closes stale permission changes on conflict', async () => {
  const fetcher = server(() => json({ detail: '账号已被其他管理员修改' }, 409));
  await mount();
  fireEvent.click(screen.getByRole('button', { name: '编辑权限' }));
  fireEvent.change(screen.getByLabelText('成员角色'), { target: { value: 'viewer' } });
  fireEvent.click(screen.getByRole('button', { name: '保存账号权限' }));
  await screen.findByText('账号已被其他管理员修改。已刷新列表，请重新核对。');
  const call = fetcher.mock.calls.find(([path]) => path.endsWith('/update'))!;
  expect(JSON.parse(call[1]!.body as string)).toEqual({
    expectedEtag: 'reviewed-etag',
    name: '仓库成员',
    role: 'viewer',
  });
  expect(screen.queryByLabelText('成员角色')).toBeNull();
  expect(screen.queryByText('账号权限已更新。')).toBeNull();
});

it('forces explicit self-reset and dispatches expired-session on committed 401', async () => {
  const fetcher = server(() => json({ detail: '账户权限或凭据已更新，请重新登录' }, 401));
  const expired = vi.fn();
  window.addEventListener('visionops:session-expired', expired);
  try {
    await mount('member');
    fireEvent.click(screen.getByRole('button', { name: '重置密码' }));
    expect(screen.queryByLabelText('由服务器生成一次性密码')).toBeNull();
    expect(
      (screen.getByRole('button', { name: '确认重置密码' }) as HTMLButtonElement).disabled,
    ).toBe(true);
    fireEvent.change(screen.getByLabelText('初始密码'), {
      target: { value: 'fixture-password-1234' },
    });
    fireEvent.click(screen.getByRole('button', { name: '确认重置密码' }));
    await screen.findByText('账户权限或凭据已更新，请重新登录');
    expect(expired).toHaveBeenCalledOnce();
    const call = fetcher.mock.calls.find(([path]) => path.endsWith('/reset-password'))!;
    expect(JSON.parse(call[1]!.body as string)).toEqual({
      expectedEtag: 'reviewed-etag',
      password: 'fixture-password-1234',
    });
    expect(screen.getByLabelText('初始密码')).toHaveProperty('value', '');
  } finally {
    window.removeEventListener('visionops:session-expired', expired);
  }
});

it('shows server-generated password only until closing, without query cache or browser storage', async () => {
  server(() => json({ user: account, initialPassword: 'fixture-once-secret-9876' }));
  const write = vi.spyOn(Storage.prototype, 'setItem');
  const client = await mount();
  fireEvent.click(screen.getByRole('button', { name: '重置密码' }));
  fireEvent.click(screen.getByLabelText('由服务器生成一次性密码'));
  fireEvent.click(screen.getByRole('button', { name: '确认重置密码' }));
  const password = await screen.findByLabelText('一次性初始密码');
  expect(password).toHaveProperty('type', 'password');
  expect(password).toHaveProperty('value', 'fixture-once-secret-9876');
  await waitFor(() =>
    expect(
      (screen.getByRole('button', { name: '已记录，关闭' }) as HTMLButtonElement).disabled,
    ).toBe(false),
  );
  fireEvent.click(screen.getByRole('button', { name: '已记录，关闭' }));
  expect(screen.queryByLabelText('一次性初始密码')).toBeNull();
  expect(
    JSON.stringify(
      client
        .getQueryCache()
        .getAll()
        .map((query) => query.state.data),
    ),
  ).not.toContain('fixture-once-secret');
  expect(write).not.toHaveBeenCalled();
  write.mockRestore();
});

it('revokes sessions with etag and leaves credentials unchanged', async () => {
  const fetcher = server();
  await mount();
  fireEvent.click(screen.getByRole('button', { name: '退出所有设备' }));
  fireEvent.click(screen.getByRole('button', { name: '确认退出所有设备' }));
  await screen.findByText('账号现有会话已撤销，密码保持有效。');
  const call = fetcher.mock.calls.find(([path]) => path.endsWith('/revoke-sessions'))!;
  expect(JSON.parse(call[1]!.body as string)).toEqual({ expectedEtag: 'reviewed-etag' });
});

it('creates a site then invalidates the shared site selector cache', async () => {
  const fetcher = server();
  const client = await mount();
  client.setQueryDefaults(['/sites'], { gcTime: Infinity });
  client.setQueryData(['/sites'], { items: [] });
  fireEvent.click(screen.getByRole('button', { name: '添加站点' }));
  fireEvent.change(screen.getByLabelText('站点名称'), { target: { value: ' 东侧仓库 ' } });
  fireEvent.click(screen.getByRole('button', { name: '创建站点' }));
  await screen.findByText('站点已创建，现在可以用于上传与场景规则。');
  const call = fetcher.mock.calls.find(
    ([path, options]) => path === '/api/admin/sites' && options?.method === 'POST',
  )!;
  expect(JSON.parse(call[1]!.body as string)).toEqual({ name: '东侧仓库' });
  await waitFor(() => expect(client.getQueryState(['/sites'])?.isInvalidated).toBe(true));
});
