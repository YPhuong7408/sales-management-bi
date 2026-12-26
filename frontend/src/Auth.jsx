import React, { useEffect, useState } from 'react';
import BrandLogo from './BrandLogo.jsx';
import { authRequest } from './authRequest.mjs';
export { authRequest };
function readRoute() {
  const [path, query] = window.location.hash.slice(2).split('?');
  const screen = ['login', 'forgot-password', 'reset-password'].includes(path) ? path : 'login';
  return { screen, token: new URLSearchParams(query).get('token') || '' };
}
function renderForm({ screen, token, busy, message, error, submit, reconnect }) {
  const title = { login: 'Đăng nhập', 'forgot-password': 'Quên / đổi mật khẩu', 'reset-password': 'Đặt mật khẩu mới' }[screen];
  const description = { login: 'Sử dụng email và mật khẩu do Admin cấp.',
    'forgot-password': 'Nhập email cá nhân đã được Admin lưu làm email đăng nhập. Hệ thống gửi liên kết dùng một lần, có hiệu lực trong 30 phút.',
    'reset-password': 'Sau khi đổi mật khẩu, bạn cần đăng nhập lại trên các thiết bị.' }[screen];
  const completed = message && screen === 'reset-password';
  return <main className="login-shell"><section className="login-card" aria-labelledby="auth-title">
    <BrandLogo /><span className="eyebrow">QUẢN TRỊ BÁN HÀNG</span><h1 id="auth-title">{title}</h1><p>{description}</p>
    {error && <p className="auth-error" role="alert">{error}</p>}
    {error && reconnect && <button type="button" disabled={busy} onClick={reconnect}>Kết nối lại</button>}
    {message && <p className="auth-success" role="status">{message}</p>}
    {!completed && <form key={screen} onSubmit={submit}>
      {screen !== 'reset-password' && <label>Email đăng nhập
        <input name="email" type="email" autoComplete={screen === 'login' ? 'username' : 'email'} required maxLength={254} /></label>}
      {['login', 'reset-password'].includes(screen) && <label>{screen === 'reset-password' ? 'Mật khẩu mới' : 'Mật khẩu'}
        <input name="password" type="password" autoComplete={screen === 'login' ? 'current-password' : 'new-password'} required minLength={screen === 'login' ? 1 : 12} maxLength={128} /></label>}
      {screen === 'reset-password' && <label>Nhập lại mật khẩu
        <input name="confirmation" type="password" autoComplete="new-password" required minLength={12} maxLength={128} /></label>}
      <button disabled={busy || (screen === 'reset-password' && !token)} type="submit">
        {busy ? 'Đang xử lý...' : ({ login: 'Đăng nhập', 'forgot-password': 'Gửi liên kết đặt lại mật khẩu', 'reset-password': 'Lưu mật khẩu mới' })[screen]}</button>
    </form>}
    {screen === 'reset-password' && !token && !completed && <p className="auth-error" role="alert">Liên kết không đầy đủ. Mở lại email hoặc <a href="#/forgot-password">yêu cầu liên kết mới</a>.</p>}
    {screen === 'login' ? <><p className="auth-switch"><a href="#/forgot-password">Quên mật khẩu?</a></p><p className="muted">Chưa có tài khoản? Liên hệ Admin để được cấp email đăng nhập, mật khẩu và quyền truy cập.</p></>
      : <p className="auth-switch"><a href="#/login">Về trang đăng nhập</a></p>}
  </section></main>;
}
export default function Auth({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [offline, setOffline] = useState(false);
  const [attempt, setAttempt] = useState(0);
  function showError(err) {
    setOffline(Boolean(err.connectionFailed));
    setError(err.message);
  }
  function reconnect() {
    setError('');
    setOffline(false);
    setLoading(true);
    setAttempt(n => n + 1);
  }
  const [route, setRoute] = useState(readRoute);
  const { screen, token } = route;
  useEffect(() => {
    const onRoute = () => { setRoute(readRoute()); setError(''); setMessage(''); };
    window.addEventListener('hashchange', onRoute);
    return () => window.removeEventListener('hashchange', onRoute);
  }, []);
  useEffect(() => {
    if (token) window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}#/${screen}`);
  }, [screen, token]);
  useEffect(() => {
    let active = true;
    async function initialize() {
      try {
        const mode = await authRequest('mode');
        if (!active) return;
        try {
          const data = await authRequest('me');
          if (active) setUser(data.user);
        } catch (err) {
          if (err.status !== 401) throw err;
          if (active && mode.localAdmin && !mode.signedOut) {
            const data = await authRequest('local-admin', {});
            if (active) setUser(data.user);
          }
        }
      } catch (err) { if (active) showError(err); }
      finally { if (active) setLoading(false); }
    }
    initialize();
    return () => { active = false; };
  }, [attempt]);
  useEffect(() => {
    if (!user) return;
    let active = true, refreshing = false;
    const refresh = async () => {
      if (refreshing) return;
      refreshing = true;
      try {
        const data = await authRequest('me');
        if (active) setUser(data.user);
      }
      catch (err) {
        if (!active) return;
        setUser(null);
        if (err.status !== 401) showError(err);
      } finally { refreshing = false; }
    };
    const interval = setInterval(refresh, 60000);
    window.addEventListener('focus', refresh);
    return () => { active = false; clearInterval(interval); window.removeEventListener('focus', refresh); };
  }, [user?.id]);
  async function submit(event) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const password = form.get('password');
    setOffline(false); setError(''); setMessage('');
    if (screen === 'reset-password' && password !== form.get('confirmation')) {
      setError('Mật khẩu nhập lại chưa khớp.'); return;
    }
    if (screen === 'reset-password' && !token) {
      setError('Vui lòng mở lại liên kết trong email hoặc yêu cầu liên kết mới.'); return;
    }
    setBusy(true);
    try {
      if (screen === 'login') {
        const identifier = String(form.get('email')).trim();
        const data = await authRequest('login', { email: identifier, password });
        formElement.reset(); setUser(data.user); window.location.hash = '/dashboard';
      } else {
        const body = screen === 'reset-password' ? { token, password } : { email: form.get('email') };
        const result = await authRequest(screen, body);
        setMessage(result.message); formElement.reset();
        if (screen === 'reset-password') setUser(null);
        if (screen === 'reset-password') setRoute({ screen, token: '' });
      }
    } catch (err) { showError(err); }
    finally { setBusy(false); }
  }
  async function logout() {
    setBusy(true); setError('');
    try { await authRequest('logout', {}); setUser(null); window.location.hash = '/login'; }
    catch (err) { showError(err); }
    finally { setBusy(false); }
  }
  if (loading) return <main className="login-shell"><p role="status">Đang kiểm tra phiên đăng nhập...</p></main>;
  const emailAction = ['reset-password', 'forgot-password'].includes(screen);
  if (user && !emailAction) return <>{error && <p className="auth-error" role="alert">{error}</p>}{children({ user, logout, busy })}</>;
  return renderForm({ screen, token, busy, message, error, submit, reconnect: offline && screen === 'login' ? reconnect : null });
}
