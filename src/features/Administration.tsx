import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { MapPin, Plus, UsersRound } from 'lucide-react';
import { ApiError, errorMessage, post } from '../api';
import { useApi } from '../hooks';
import type { List, Site } from '../types';
import { Button, Empty, ErrorBanner, Loading, Modal, Notice } from '../components/ui';
type Role = 'viewer' | 'operator' | 'admin';
type Account = {
  id: string;
  username: string;
  name: string;
  role: string;
  enabled: boolean;
  managed: boolean;
  etag: string;
};
type AccountList = { items: Account[]; total: number; limits: { usersPerTenant: number } };
type AccountResponse = { user: Account; initialPassword?: string; revokedSessions?: number };
type EditAction = { type: 'edit' | 'disable' | 'reset' | 'revoke'; account: Account };
const roleLabels: Record<string, string> = {
  admin: '管理员',
  operator: '操作员',
  viewer: '只读成员',
  disabled: '已停用',
};

export function Administration({ currentUserId }: { currentUserId: string }) {
  const [open, setOpen] = useState(false);
  const [offset, setOffset] = useState(0);
  const [create, setCreate] = useState(false);
  const [newSite, setNewSite] = useState(false);
  const [action, setAction] = useState<EditAction | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const client = useQueryClient();
  const users = useApi<AccountList>(`/admin/users?limit=50&offset=${offset}`, undefined, open);
  const sites = useApi<List<Site>>('/admin/sites', undefined, open);
  async function refresh() {
    await client.invalidateQueries({
      predicate: (query) =>
        typeof query.queryKey[0] === 'string' &&
        (query.queryKey[0].startsWith('/admin/') ||
          ['/sites', '/audit'].includes(query.queryKey[0])),
    });
  }
  async function saved(message: string) {
    setError('');
    setNotice(message);
    await refresh();
  }
  async function conflict(message: string) {
    setAction(null);
    setNotice('');
    setError(`${message}。已刷新列表，请重新核对。`);
    await refresh();
  }
  return (
    <section className="panel listing-panel administration-panel">
      <div className="release-heading">
        <UsersRound size={22} />
        <div>
          <h2>账号与站点管理</h2>
          <p>管理当前工作空间成员和业务站点，变更保留审计记录。</p>
        </div>
        <Button aria-expanded={open} onClick={() => setOpen((value) => !value)}>
          {open ? '收起管理' : '打开管理'}
        </Button>
      </div>
      {open && (
        <>
          {notice && <Notice>{notice}</Notice>}
          {error && <ErrorBanner message={error} />}
          <div className="admin-toolbar">
            <h3>工作空间成员</h3>
            <Button variant="primary" onClick={() => setCreate(true)}>
              <Plus size={16} />
              添加账号
            </Button>
          </div>
          {users.isLoading ? (
            <Loading />
          ) : users.isError ? (
            <ErrorBanner message={errorMessage(users.error)} retry={() => void users.refetch()} />
          ) : !users.data?.items.length ? (
            <Empty title="当前页暂无账号" />
          ) : (
            <div className="table-scroll">
              <table className="data-table accounts-table">
                <thead>
                  <tr>
                    <th>姓名 / 登录账号</th>
                    <th>权限</th>
                    <th>状态</th>
                    <th>管理操作</th>
                  </tr>
                </thead>
                <tbody>
                  {users.data.items.map((account) => (
                    <tr key={account.id}>
                      <td>
                        <strong>
                          {account.name}
                          {account.id === currentUserId ? '（我）' : ''}
                        </strong>
                        <small>{account.username}</small>
                      </td>
                      <td>{roleLabels[account.role] ?? account.role}</td>
                      <td>
                        <span
                          className={`status ${account.enabled ? 'status-confirmed' : 'status-dismissed'}`}
                        >
                          {account.enabled ? '有效' : '已停用'}
                        </span>
                        {!account.managed && <small>受保护账号</small>}
                      </td>
                      <td>
                        <div className="release-actions">
                          <button
                            className="text-button"
                            disabled={!account.managed || !account.enabled}
                            onClick={() => setAction({ type: 'edit', account })}
                          >
                            编辑权限
                          </button>
                          <button
                            className="text-button"
                            disabled={!account.managed || !account.enabled}
                            onClick={() => setAction({ type: 'revoke', account })}
                          >
                            退出所有设备
                          </button>
                          <button
                            className="text-button"
                            disabled={!account.managed}
                            onClick={() => setAction({ type: 'reset', account })}
                          >
                            {account.enabled ? '重置密码' : '重置并启用'}
                          </button>
                          <button
                            className="text-button"
                            disabled={!account.managed || !account.enabled}
                            onClick={() => setAction({ type: 'disable', account })}
                          >
                            停用
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="admin-pagination">
            <span>共 {users.data?.total ?? 0} 个账号 · 每页 50 条</span>
            <Button
              disabled={offset === 0 || users.isFetching}
              onClick={() => setOffset((value) => Math.max(0, value - 50))}
            >
              上一页
            </Button>
            <Button
              disabled={!users.data || offset + 50 >= users.data.total || users.isFetching}
              onClick={() => setOffset((value) => value + 50)}
            >
              下一页
            </Button>
          </div>
          <div className="admin-toolbar">
            <h3>
              <MapPin size={17} />
              业务站点
            </h3>
            <Button onClick={() => setNewSite(true)}>
              <Plus size={16} />
              添加站点
            </Button>
          </div>
          {sites.isLoading ? (
            <Loading />
          ) : sites.isError ? (
            <ErrorBanner message={errorMessage(sites.error)} retry={() => void sites.refetch()} />
          ) : (
            <div className="admin-sites">
              {sites.data?.items.map((site) => (
                <span key={site.id}>
                  <MapPin size={14} />
                  {site.name}
                </span>
              ))}
              {!sites.data?.items.length && (
                <p className="helper-text">尚无站点，创建后即可在上传和场景规则中使用。</p>
              )}
            </div>
          )}
        </>
      )}
      {create && (
        <AccountPasswordDialog
          onClose={() => setCreate(false)}
          onSaved={async () => {
            await saved('账号已创建。请通过合适的渠道向成员交付初始凭据。');
          }}
          onConflict={conflict}
        />
      )}
      {action?.type === 'reset' && (
        <AccountPasswordDialog
          account={action.account}
          self={action.account.id === currentUserId}
          onClose={() => setAction(null)}
          onSaved={async () => {
            await saved('密码已重置，目标账号的旧会话已撤销。');
          }}
          onConflict={conflict}
        />
      )}
      {action && action.type !== 'reset' && (
        <AccountChange
          action={action}
          self={action.account.id === currentUserId}
          onClose={() => setAction(null)}
          onConflict={conflict}
          onSaved={async () => {
            const message =
              action.type === 'disable'
                ? '账号已停用，原有业务与审计记录保留。'
                : action.type === 'revoke'
                  ? '账号现有会话已撤销，密码保持有效。'
                  : '账号权限已更新。';
            setAction(null);
            await saved(message);
          }}
        />
      )}
      {newSite && (
        <CreateSite
          onClose={() => setNewSite(false)}
          onSaved={async () => {
            setNewSite(false);
            await saved('站点已创建，现在可以用于上传与场景规则。');
          }}
        />
      )}
    </section>
  );
}

function AccountPasswordDialog({
  account,
  self = false,
  onClose,
  onSaved,
  onConflict,
}: {
  account?: Account;
  self?: boolean;
  onClose: () => void;
  onSaved: () => Promise<void>;
  onConflict: (message: string) => Promise<void>;
}) {
  const [username, setUsername] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState<Role>('operator');
  const [password, setPassword] = useState('');
  const [generate, setGenerate] = useState(false);
  const [secret, setSecret] = useState('');
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const secure = window.location.protocol === 'https:';
  function close() {
    if (!busy) {
      setPassword('');
      setSecret('');
      setVisible(false);
      onClose();
    }
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const payload = {
        ...(account
          ? { expectedEtag: account.etag }
          : { username: username.trim(), name: name.trim(), role }),
        ...(!generate ? { password } : {}),
      };
      const response = await post<AccountResponse>(
        account ? `/admin/users/${account.id}/reset-password` : '/admin/users',
        payload,
      );
      setPassword('');
      if (response.initialPassword) setSecret(response.initialPassword);
      await onSaved();
      if (!response.initialPassword) onClose();
    } catch (error) {
      if (account && error instanceof ApiError && error.status === 409)
        await onConflict(error.message);
      else setError(errorMessage(error));
    } finally {
      setPassword('');
      setBusy(false);
    }
  }
  return (
    <Modal
      title={
        secret
          ? '请保存一次性初始密码'
          : account
            ? `重置密码 · ${account.name}`
            : '添加工作空间账号'
      }
      onClose={close}
    >
      {secret ? (
        <>
          <p className="modal-intro">
            这是服务器本次生成的初始密码，关闭后无法再次查看。页面不会将它写入本地存储或账号列表。
          </p>
          <label className="form-label">
            一次性初始密码
            <input
              type={visible ? 'text' : 'password'}
              value={secret}
              readOnly
              autoComplete="off"
              spellCheck={false}
            />
          </label>
          <div className="modal-footer">
            <Button onClick={() => setVisible((value) => !value)}>
              {visible ? '隐藏密码' : '显示密码'}
            </Button>
            <Button variant="primary" disabled={busy} onClick={close}>
              已记录，关闭
            </Button>
          </div>
        </>
      ) : (
        <form onSubmit={submit}>
          <p className="modal-intro">
            {account
              ? '重置将撤销该账号所有旧会话。停用账号将重新启用；重置自己的密码后需重新登录。'
              : '账号仅属于当前工作空间。请设置至少 16 个字符的初始密码。'}
          </p>
          {!account && (
            <>
              <label className="form-label">
                登录账号
                <input
                  required
                  minLength={3}
                  maxLength={120}
                  pattern="[A-Za-z0-9][A-Za-z0-9_.@\-]+"
                  aria-describedby="account-username-help"
                  value={username}
                  disabled={busy}
                  onChange={(event) => setUsername(event.target.value)}
                  autoComplete="off"
                />
              </label>
              <p id="account-username-help" className="helper-text">
                3–120 位，以字母或数字开头，支持字母、数字及 _ . @ -
              </p>
              <label className="form-label">
                成员姓名
                <input
                  required
                  maxLength={120}
                  value={name}
                  disabled={busy}
                  onChange={(event) => setName(event.target.value)}
                />
              </label>
              <label className="form-label">
                成员角色
                <select
                  value={role}
                  disabled={busy}
                  onChange={(event) => setRole(event.target.value as Role)}
                >
                  <option value="viewer">只读成员</option>
                  <option value="operator">操作员</option>
                  <option value="admin">管理员</option>
                </select>
              </label>
            </>
          )}
          {secure && !self && (
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={generate}
                disabled={busy}
                onChange={(event) => {
                  setGenerate(event.target.checked);
                  setPassword('');
                }}
              />
              由服务器生成一次性密码
            </label>
          )}
          {!generate && (
            <label className="form-label">
              初始密码
              <input
                type="password"
                required
                minLength={16}
                maxLength={256}
                value={password}
                disabled={busy}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="new-password"
              />
            </label>
          )}
          {!secure && (
            <p className="helper-text">
              当前为本机 HTTP，请显式输入初始密码。正式使用应通过 HTTPS 访问。
            </p>
          )}
          {self && (
            <p className="helper-text">重置自己的密码必须显式输入，成功后当前会话会退出。</p>
          )}
          {error && <ErrorBanner message={error} />}
          <div className="modal-footer">
            <Button type="button" disabled={busy} onClick={close}>
              取消
            </Button>
            <Button
              variant="primary"
              type="submit"
              busy={busy}
              disabled={
                (!account && (!username.trim() || !name.trim())) ||
                (!generate && password.length < 16)
              }
            >
              {account ? '确认重置密码' : '创建账号'}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}
function AccountChange({
  action,
  self,
  onClose,
  onSaved,
  onConflict,
}: {
  action: EditAction;
  self: boolean;
  onClose: () => void;
  onSaved: () => Promise<void>;
  onConflict: (message: string) => Promise<void>;
}) {
  const [name, setName] = useState(action.account.name);
  const [role, setRole] = useState(action.account.role as Role);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const disabling = action.type === 'disable';
  const revoking = action.type === 'revoke';
  const editing = action.type === 'edit';
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await post(
        `/admin/users/${action.account.id}/${disabling ? 'disable' : revoking ? 'revoke-sessions' : 'update'}`,
        {
          expectedEtag: action.account.etag,
          ...(editing ? { name: name.trim(), role } : {}),
        },
      );
      await onSaved();
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) await onConflict(error.message);
      else setError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title={
        disabling
          ? `停用账号 · ${action.account.name}`
          : revoking
            ? `退出所有设备 · ${action.account.name}`
            : `编辑账号 · ${action.account.username}`
      }
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <form onSubmit={submit}>
        <p className="modal-intro">
          {disabling
            ? '停用会撤销当前会话并禁止登录，历史业务和审计记录仍保留。最后一个有效管理员不能停用。'
            : revoking
              ? '撤销该账号当前所有登录会话。账号和密码仍有效，成员可重新登录。'
              : '角色变更将影响当前工作空间权限，服务端会保护最后一个有效管理员。'}
          {self && ' 修改自己的角色、重置凭据或撤销会话后需要重新登录。'}
        </p>
        {editing && (
          <>
            <label className="form-label">
              成员姓名
              <input
                required
                maxLength={120}
                value={name}
                disabled={busy}
                onChange={(event) => setName(event.target.value)}
              />
            </label>
            <label className="form-label">
              成员角色
              <select
                value={role}
                disabled={busy}
                onChange={(event) => setRole(event.target.value as Role)}
              >
                <option value="viewer">只读成员</option>
                <option value="operator">操作员</option>
                <option value="admin">管理员</option>
              </select>
            </label>
          </>
        )}
        {error && <ErrorBanner message={error} />}
        <div className="modal-footer">
          <Button type="button" disabled={busy} onClick={onClose}>
            取消
          </Button>
          <Button
            type="submit"
            variant={disabling ? 'danger' : 'primary'}
            busy={busy}
            disabled={editing && !name.trim()}
          >
            {disabling ? '确认停用' : revoking ? '确认退出所有设备' : '保存账号权限'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
function CreateSite({ onClose, onSaved }: { onClose: () => void; onSaved: () => Promise<void> }) {
  const [name, setName] = useState(''),
    [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await post('/admin/sites', { name: name.trim() });
      await onSaved();
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title="添加业务站点"
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <form onSubmit={submit}>
        <p className="modal-intro">站点用于区分事件、样本和场景规则的业务范围。</p>
        <label className="form-label">
          站点名称
          <input
            required
            maxLength={120}
            value={name}
            disabled={busy}
            onChange={(event) => setName(event.target.value)}
            placeholder="例如：东侧仓库"
          />
        </label>
        {error && <ErrorBanner message={error} />}
        <div className="modal-footer">
          <Button type="button" disabled={busy} onClick={onClose}>
            取消
          </Button>
          <Button type="submit" variant="primary" busy={busy} disabled={!name.trim()}>
            创建站点
          </Button>
        </div>
      </form>
    </Modal>
  );
}
