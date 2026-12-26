import { digest, newToken } from './security.js';

export function isLoopbackRequest(req) {
  return ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress) &&
    ['localhost', '127.0.0.1', '[::1]', '::1'].includes(req.hostname) &&
    !req.headers['x-forwarded-for'] && !req.headers['forwarded'];
}

// Explicit local-development convenience requested by the project owner.
// Never persists a fictitious employee/account or works on a production server.
export function createLocalAdmin({ enabled = false, secure = false } = {}) {
  const sessions = new Map();
  const cookie = 'salesbi_local_admin';
  const signedOutCookie = 'salesbi_local_signed_out';
  const options = { httpOnly: true, sameSite: 'strict', path: '/', secure: false };
  const readCookie = (req, name) => (req.headers.cookie ?? '').split(';').map(value => value.trim())
    .find(value => value.startsWith(`${name}=`))?.slice(name.length + 1);
  const allowed = req => enabled && !secure && process.env.NODE_ENV !== 'production' &&
    isLoopbackRequest(req);
  const user = { id: null, employeeId: null, username: null, name: 'Admin cục bộ',
    role: 'Admin', storeId: null, localAdmin: true };
  return {
    allowed,
    signedOut(req) { return readCookie(req, signedOutCookie) === '1'; },
    find(req) {
      if (!allowed(req)) return null;
      const raw = readCookie(req, cookie);
      if (!/^[a-f0-9]{64}$/.test(raw ?? '')) return null;
      const expires = sessions.get(digest(raw));
      if (!expires || expires <= Date.now()) return null;
      return user;
    },
    enter(req, res) {
      if (!allowed(req)) return null;
      for (const [key, expiry] of sessions) if (expiry <= Date.now()) sessions.delete(key);
      const previous = readCookie(req, cookie);
      if (previous) sessions.delete(digest(previous));
      if (sessions.size >= 256) sessions.delete(sessions.keys().next().value);
      const raw = newToken();
      sessions.set(digest(raw), Date.now() + 30 * 86400000);
      res.cookie(cookie, raw, { ...options, maxAge: 30 * 86400000 });
      res.clearCookie(signedOutCookie, options);
      return user;
    },
    logout(req, res) {
      if (!allowed(req)) return;
      const raw = readCookie(req, cookie);
      if (raw) sessions.delete(digest(raw));
      res.clearCookie(cookie, options);
      if (allowed(req)) res.cookie(signedOutCookie, '1', { ...options, maxAge: 30 * 86400000 });
    },
  };
}
