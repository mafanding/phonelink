import { useEffect, useState } from 'react';
import { BrowserRouter, NavLink, Route, Routes } from 'react-router-dom';
import { Activity, History, LogOut, MessageSquare, Moon, Phone, Sun, X } from 'lucide-react';
import { ClientProvider, useClient } from './lib/client';
import { CellularAudioProvider, useCellularAudio } from './lib/audio';
import { applyTheme, getInitialTheme, type ThemeMode } from './lib/theme';
import { Dialer } from './pages/Dialer';
import { SmsPage } from './pages/SmsPage';
import { CallsPage } from './pages/CallsPage';
import { StatusPage } from './pages/StatusPage';

function LoginGate() {
  const { login, authError, adminConfigured } = useClient();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password || submitting) return;
    setSubmitting(true);
    try {
      await login(username, password);
      setPassword('');
    } catch {
      // authError is already updated in ClientProvider
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="login-wrap">
      <form className="card login-card" onSubmit={e => void handleSubmit(e)}>
        <h1 className="card__title" style={{ fontSize: 20 }}>PhoneLink</h1>
        <p className="muted">请输入管理员账号与密码登录远程电话与短信控制台。</p>
        {!adminConfigured && (
          <p className="muted" style={{ color: 'var(--warn)' }} role="alert">
            管理员密码尚未配置，请在服务端 config.yaml 填写 admin.password 并重启服务。
          </p>
        )}
        <div className="field">
          <label htmlFor="login-username">用户名</label>
          <input
            id="login-username"
            className="input"
            type="text"
            autoComplete="username"
            placeholder="请输入用户名"
            value={username}
            onChange={e => setUsername(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="login-password">密码</label>
          <input
            id="login-password"
            className="input"
            type="password"
            autoComplete="current-password"
            placeholder="请输入密码"
            value={password}
            onChange={e => setPassword(e.target.value)}
          />
        </div>
        {authError && (
          <p className="muted" style={{ color: 'var(--danger)' }} role="alert">
            {authError}
          </p>
        )}
        <button className="btn" type="submit" disabled={!adminConfigured || !username.trim() || !password || submitting}>
          {submitting ? '登录中…' : '登录控制台'}
        </button>
      </form>
    </div>
  );
}

function Shell() {
  const { authState, logout, wsStatus, hosts, activeHost, activeHostId, setActiveHostId, alerts, dismissAlert } = useClient();
  const audio = useCellularAudio();
  const [theme, setTheme] = useState<ThemeMode>(getInitialTheme);

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  if (authState === 'checking') {
    return (
      <div className="login-wrap">
        <div className="card login-card">
          <p className="muted">正在检查登录状态…</p>
        </div>
      </div>
    );
  }

  if (authState !== 'authenticated') return <LoginGate />;

  const hostOnline = wsStatus === 'online' && Boolean(activeHost?.connected);

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar__brand">
          <Phone size={18} />
          <span>PhoneLink</span>
          {hosts.length > 1 ? (
            <select
              aria-label="选择设备线路"
              className="select"
              style={{ width: 'auto', padding: '4px 10px', fontSize: 13 }}
              value={activeHostId}
              onChange={e => setActiveHostId(e.target.value)}
            >
              {hosts.map(h => (
                <option key={h.id} value={h.id}>
                  {h.connected ? '● ' : '○ '}
                  {h.name} ({h.id})
                </option>
              ))}
            </select>
          ) : (
            activeHost && (
              <span className={`pill ${hostOnline ? 'pill--ok' : 'pill--warn'}`}>
                <span className={`dot ${hostOnline ? 'dot--ok' : 'dot--warn'}`} />
                {activeHost.name}
              </span>
            )
          )}
        </div>
        <div className="topbar__actions">
          <button
            className="btn--icon"
            title={theme === 'dark' ? '切换浅色主题' : '切换深色主题'}
            onClick={() => setTheme(t => (t === 'dark' ? 'light' : 'dark'))}
          >
            {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
          </button>
          <button className="btn--icon" title="退出登录" onClick={() => void logout()}>
            <LogOut size={16} />
          </button>
        </div>
      </header>

      {audio.phase !== 'idle' && (
        <div className="active-call-bar" role="status">
          <span>
            {audio.phase === 'connecting' ? '正在连接通话音频…' : '通话语音进行中'}
            {activeHost?.call.number ? ` · ${activeHost.call.number}` : ''}
          </span>
          <button className="btn btn--danger" style={{ padding: '6px 12px', fontSize: 13 }} onClick={audio.stop}>
            结束音频
          </button>
        </div>
      )}

      {alerts.length > 0 && (
        <div className="alert-stack" aria-live="polite">
          {alerts.slice(0, 3).map(a => (
            <div key={a.id} className={`alert-banner alert-banner--${a.kind}`}>
              <div>
                <strong>{a.title}</strong>
                <div className="muted">{a.body}</div>
              </div>
              <button className="btn--icon" aria-label="关闭提醒" onClick={() => dismissAlert(a.id)}>
                <X size={14} />
              </button>
            </div>
          ))}
        </div>
      )}

      <main className="main-content">
        <Routes>
          <Route path="/" element={<Dialer />} />
          <Route path="/sms" element={<SmsPage />} />
          <Route path="/calls" element={<CallsPage />} />
          <Route path="/status" element={<StatusPage />} />
        </Routes>
      </main>

      <nav className="bottom-nav" aria-label="主导航">
        <div className="bottom-nav__inner">
          <NavLink to="/" end className={({ isActive }) => `nav-link ${isActive ? 'nav-link--active' : ''}`}>
            <Phone size={18} />
            <span>电话</span>
          </NavLink>
          <NavLink to="/sms" className={({ isActive }) => `nav-link ${isActive ? 'nav-link--active' : ''}`}>
            <MessageSquare size={18} />
            <span>短信</span>
          </NavLink>
          <NavLink to="/calls" className={({ isActive }) => `nav-link ${isActive ? 'nav-link--active' : ''}`}>
            <History size={18} />
            <span>通话记录</span>
          </NavLink>
          <NavLink to="/status" className={({ isActive }) => `nav-link ${isActive ? 'nav-link--active' : ''}`}>
            <Activity size={18} />
            <span>线路状态</span>
          </NavLink>
        </div>
      </nav>
    </div>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <ClientProvider>
        <CellularAudioProvider>
          <Shell />
        </CellularAudioProvider>
      </ClientProvider>
    </BrowserRouter>
  );
}
