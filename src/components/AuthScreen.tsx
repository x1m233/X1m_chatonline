import { useState, type FormEvent } from 'react';
import {
  ArrowRight,
  Check,
  Eye,
  EyeOff,
  FolderUp,
  LoaderCircle,
  LockKeyhole,
  Palette,
  ScrollText,
  Sparkles,
  UserRound,
  WifiOff,
  Zap,
} from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { cn } from '@/lib/utils';
import { Logo } from './Logo';

type Mode = 'login' | 'register';

export function AuthScreen({
  onAuthenticated,
  onOpenThemes,
  onOpenChangelog,
}: {
  onAuthenticated: () => Promise<void>;
  onOpenThemes: () => void;
  onOpenChangelog: () => void;
}) {
  const [mode, setMode] = useState<Mode>('login');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState<'form' | 'guest' | null>(null);
  const [error, setError] = useState('');

  const switchMode = (next: Mode) => {
    setMode(next);
    setError('');
    setPassword('');
    setConfirmPassword('');
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    const cleanUsername = username.trim();
    if (!cleanUsername) {
      setError('请输入用户名');
      return;
    }
    if (mode === 'register') {
      if (!/^[a-zA-Z0-9_]{3,20}$/.test(cleanUsername)) {
        setError('用户名需为 3–20 位字母、数字或下划线');
        return;
      }
      if (!displayName.trim()) {
        setError('请输入一个让大家记住你的昵称');
        return;
      }
      if (password.length < 8) {
        setError('密码至少需要 8 位');
        return;
      }
      if (password !== confirmPassword) {
        setError('两次输入的密码不一致');
        return;
      }
    }
    if (!password) {
      setError('请输入密码');
      return;
    }
    setLoading('form');
    try {
      if (mode === 'login') {
        await api.login({ username: cleanUsername, password });
      } else {
        await api.register({ username: cleanUsername, displayName: displayName.trim(), password });
      }
      await onAuthenticated();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '操作失败，请稍后重试');
    } finally {
      setLoading(null);
    }
  };

  const enterAsGuest = async () => {
    setError('');
    setLoading('guest');
    try {
      await api.guest();
      await onAuthenticated();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '暂时无法进入体验模式，请稍后重试');
    } finally {
      setLoading(null);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-orb auth-orb-one" aria-hidden="true" />
      <div className="auth-orb auth-orb-two" aria-hidden="true" />
      <header className="auth-topbar">
        <Logo />
        <div className="auth-top-actions">
          <button type="button" className="glass-pill" onClick={onOpenChangelog}>
            <ScrollText size={15} />
            更新日志
          </button>
          <button type="button" className="glass-pill" onClick={onOpenThemes}>
            <Palette size={15} />
            切换皮肤
          </button>
        </div>
      </header>

      <main className="auth-layout">
        <section className="auth-hero">
          <div className="hero-eyebrow">
            <Sparkles size={14} />
            X1M CHAT · 全新 2.0
          </div>
          <h1>
            让每一次对话，
            <br />
            <span className="gradient-text">都有回声。</span>
          </h1>
          <p className="hero-lead">
            一个更轻、更快、更好看的实时聊天空间。把频道、私信、文件与那些重要的人，安放在同一个舒服的地方。
          </p>
          <div className="hero-features">
            <span>
              <Zap size={15} /> 实时同步
            </span>
            <span>
              <FolderUp size={15} /> 图片与文件
            </span>
            <span>
              <Palette size={15} /> 六套主题
            </span>
            <span>
              <WifiOff size={15} /> 离线待发
            </span>
          </div>

          <div className="hero-showcase" aria-hidden="true">
            <div className="showcase-window">
              <div className="showcase-window-bar">
                <div className="showcase-dots">
                  <i />
                  <i />
                  <i />
                </div>
                <span># 大厅</span>
                <div className="showcase-people">
                  <span className="mini-avatar avatar-tone-rose">🪐</span>
                  <span className="mini-avatar avatar-tone-ocean">🧩</span>
                  <span className="mini-avatar avatar-tone-amber">🎨</span>
                </div>
              </div>
              <div className="showcase-chat">
                <div className="showcase-row">
                  <span className="mini-avatar avatar-tone-rose">🪐</span>
                  <div>
                    <small>林小满 · 10:24</small>
                    <p className="showcase-bubble other">新大厅的配色好舒服，像清晨的雾。</p>
                  </div>
                </div>
                <div className="showcase-row own">
                  <div>
                    <small>你 · 10:24 <span className="showcase-read"><Check size={11} /> 已读</span></small>
                    <p className="showcase-bubble own">那要不要把今晚的主题换成「午夜」？</p>
                  </div>
                </div>
                <div className="showcase-row">
                  <span className="mini-avatar avatar-tone-amber">🎨</span>
                  <div>
                    <small>Mika · 10:25</small>
                    <div className="showcase-card">
                      <span className="showcase-card-thumb" />
                      <div>
                        <b>午夜灵感板.png</b>
                        <small>PNG · 2.4 MB</small>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
              <div className="showcase-composer">
                <span>写下此刻的想法…</span>
                <i>
                  <ArrowRight size={14} />
                </i>
              </div>
            </div>
            <div className="floating-note note-top">
              <span className="note-icon">
                <Palette size={16} />
              </span>
              <div>
                <b>6 套精选皮肤</b>
                <small>总有一款适合此刻的心情</small>
              </div>
            </div>
            <div className="floating-note note-bottom">
              <span className="note-icon green">
                <Check size={16} />
              </span>
              <div>
                <b>消息稳稳送达</b>
                <small>断线自动重连 · 离线队列</small>
              </div>
            </div>
          </div>
        </section>

        <section className="auth-card-wrap">
          <div className="auth-card">
            <div className="auth-card-head">
              <span className="auth-card-kicker">{mode === 'login' ? '欢迎回来' : '加入 X1M'}</span>
              <h2>{mode === 'login' ? '继续你的对话' : '创建你的空间'}</h2>
              <p>{mode === 'login' ? '登录后，频道与私信都在等你。' : '只需半分钟，找到属于你的频道。'}</p>
            </div>

            <div className="auth-tabs" role="tablist" aria-label="登录或注册">
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'login'}
                className={cn(mode === 'login' && 'active')}
                onClick={() => switchMode('login')}
              >
                登录
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'register'}
                className={cn(mode === 'register' && 'active')}
                onClick={() => switchMode('register')}
              >
                注册新账号
              </button>
            </div>

            <form className="auth-form" onSubmit={submit} noValidate>
              <label className="field">
                <span>用户名</span>
                <div className="input-shell">
                  <UserRound size={17} />
                  <input
                    value={username}
                    onChange={(event) => setUsername(event.target.value)}
                    placeholder={mode === 'login' ? '输入用户名' : '3–20 位字母、数字或下划线'}
                    autoComplete="username"
                    autoCapitalize="none"
                    spellCheck={false}
                    disabled={loading !== null}
                    data-autofocus
                  />
                </div>
              </label>

              {mode === 'register' && (
                <label className="field">
                  <span>昵称</span>
                  <div className="input-shell">
                    <Sparkles size={17} />
                    <input
                      value={displayName}
                      onChange={(event) => setDisplayName(event.target.value)}
                      placeholder="大家会这样称呼你"
                      maxLength={24}
                      autoComplete="nickname"
                      disabled={loading !== null}
                    />
                  </div>
                </label>
              )}

              <label className="field">
                <span>密码</span>
                <div className="input-shell">
                  <LockKeyhole size={17} />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder={mode === 'login' ? '输入密码' : '至少 8 位，给它一点安全感'}
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    disabled={loading !== null}
                  />
                  <button
                    type="button"
                    className="input-trailing"
                    onClick={() => setShowPassword((value) => !value)}
                    aria-label={showPassword ? '隐藏密码' : '显示密码'}
                    tabIndex={-1}
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </label>

              {mode === 'register' && (
                <label className="field">
                  <span>确认密码</span>
                  <div className="input-shell">
                    <LockKeyhole size={17} />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={confirmPassword}
                      onChange={(event) => setConfirmPassword(event.target.value)}
                      placeholder="再输入一次密码"
                      autoComplete="new-password"
                      disabled={loading !== null}
                    />
                  </div>
                </label>
              )}

              {error && (
                <div className="auth-error" role="alert">
                  {error}
                </div>
              )}

              <button type="submit" className="btn btn-primary btn-lg auth-submit" disabled={loading !== null}>
                {loading === 'form' ? (
                  <>
                    <LoaderCircle size={18} className="spin" /> 正在进入…
                  </>
                ) : (
                  <>
                    {mode === 'login' ? '进入聊天空间' : '创建账号并进入'}
                    <ArrowRight size={18} />
                  </>
                )}
              </button>
            </form>

            <div className="auth-divider">
              <span>或者，先随便逛逛</span>
            </div>

            <button type="button" className="btn btn-ghost btn-lg guest-btn" onClick={enterAsGuest} disabled={loading !== null}>
              {loading === 'guest' ? <LoaderCircle size={18} className="spin" /> : <Sparkles size={17} />}
              以游客身份快速体验
            </button>
            <p className="auth-footnote">
              {mode === 'register' ? '注册即表示你愿意友善地对待这里的每一次对话。' : '游客也能发消息、换皮肤，记录会保存在当前账号中。'}
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}
