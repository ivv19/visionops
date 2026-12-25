import { useState } from 'react';
import { ArrowRight, ShieldCheck } from 'lucide-react';
import type { Session } from '../types';
import { errorMessage, post } from '../api';
import { Button, ErrorBanner } from '../components/ui';
import { publicAsset } from '../features/publicAsset';
export function Login({
  onLogin,
  initialError,
  retry,
}: {
  onLogin: (session: Session) => void;
  initialError: string;
  retry: () => void;
}) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(initialError);
  async function login(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      onLogin(await post<Session>('/auth/login', { username, password }));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="login-page">
      <div className="login-brand">
        <img src={publicAsset('favicon.svg')} alt="" />
        <strong>VisionOps</strong>
      </div>
      <section className="login-card">
        <ShieldCheck size={32} />
        <h1>欢迎回到工作空间</h1>
        <p>登录，继续你的现场巡检与事件复核。</p>
        <form onSubmit={login}>
          <label className="form-label">
            用户名
            <input
              autoComplete="username"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
            />
          </label>
          <label className="form-label">
            密码
            <input
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          {error && <ErrorBanner message={error} />}
          <Button type="submit" variant="primary" busy={busy}>
            登录工作空间
            <ArrowRight size={17} />
          </Button>
        </form>
        <button className="text-button login-retry" onClick={retry}>
          重新检查服务连接
        </button>
      </section>
      <p className="login-footer">园区与仓储多模态视觉巡检平台</p>
    </main>
  );
}
