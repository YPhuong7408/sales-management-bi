import express from 'express';
import { authRepository } from './repository.js';
import { digest, newToken, verifyPassword, publicUser, usableUser, sessionMinutes } from './security.js';
import { canAccessModule, canAccessStore } from './permissions.js';
import { createEmailRoutes, normalizeEmail } from './email-routes.js';
import { createLocalAdmin, isLoopbackRequest } from './local-admin.js';

export function createAuth({ repository = authRepository, origin = process.env.APP_ORIGIN || 'http://localhost:5173',
  secure = process.env.NODE_ENV === 'production', emailStore, mailer, localAdmin = false } = {}) {
  const router = express.Router();
  const cookieName = secure ? '__Host-salesbi_session' : 'salesbi_session';
  const cookieOptions = { httpOnly: true, secure, sameSite: 'strict', path: '/' };
  const local = createLocalAdmin({ enabled: localAdmin, secure });
  function token(req) {
    const value = (req.headers.cookie ?? '').split(';').map(s => s.trim())
      .find(s => s.startsWith(`${cookieName}=`))?.slice(cookieName.length + 1);
    return /^[a-f0-9]{64}$/.test(value ?? '') ? value : null;
  }
  function protectWrite(req, res, next) {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    const allowedOrigins = local.allowed(req) || (!secure && !process.env.APP_ORIGIN && origin === 'http://localhost:5173')
      ? [origin, 'http://localhost:5173', 'http://127.0.0.1:5173'] : [origin];
    // Vite preserves the frontend Host when proxying /api, including fallback ports.
    const developmentSameOrigin = !secure && process.env.NODE_ENV !== 'production' &&
      isLoopbackRequest(req) && req.get('origin') === `${req.protocol}://${req.get('host')}`;
    if ((!allowedOrigins.includes(req.get('origin')) && !developmentSameOrigin) || !req.is('application/json')) {
      return res.status(403).json({ error: 'FORBIDDEN', message: 'Nguồn yêu cầu không hợp lệ.' });
    }
    next();
  }
  async function requireAuth(req, res, next) {
    res.set('Cache-Control', 'no-store');
    try {
      const localUser = local.find(req);
      if (localUser) { req.user = localUser; return next(); }
      const value = token(req);
      const user = value ? await repository.findSession(digest(value)) : null;
      if (!usableUser(user)) {
        res.clearCookie(cookieName, cookieOptions);
        return res.status(401).json({ error: 'UNAUTHENTICATED', message: 'Vui lòng đăng nhập lại.' });
      }
      req.user = publicUser(user);
      next();
    } catch (error) { next(error); }
  }
  router.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  router.use(protectWrite);
  router.get('/mode', (req, res) => res.json({ localAdmin: local.allowed(req), signedOut: local.signedOut(req) }));
  router.post('/local-admin', (req, res) => {
    if (!local.allowed(req)) return res.status(404).json({ error: 'NOT_FOUND' });
    let localOrigin = false;
    try { localOrigin = ['localhost', '127.0.0.1', '[::1]'].includes(new URL(req.get('origin')).hostname); } catch { /* deny */ }
    if (!localOrigin) return res.status(403).json({ error: 'FORBIDDEN' });
    if (local.signedOut(req) && req.body?.resume !== true) {
      return res.status(401).json({ error: 'SIGNED_OUT', message: 'Bạn đã đăng xuất.' });
    }
    res.clearCookie(cookieName, cookieOptions);
    res.json({ user: local.enter(req, res) });
  });
  router.use(createEmailRoutes({ repository, emailStore, mailer }));
  router.post('/login', async (req, res, next) => {
    try {
      const { password } = req.body ?? {};
      const email = normalizeEmail(req.body?.email);
      const username = email ?? req.body?.username;
      if ((!email && (typeof username !== 'string' || !/^[A-Za-z0-9_.-]{3,80}$/.test(username))) ||
        typeof password !== 'string' || password.length < 1 || password.length > 128) {
        return res.status(400).json({ error: 'VALIDATION_ERROR', message: 'Kiểm tra tên đăng nhập và mật khẩu (tối đa 128 ký tự).' });
      }
      // Username budget prevents distributed guessing; IP budget limits username spraying.
      for (const key of [`user:${username.toLowerCase()}`, `ip:${req.ip}`]) {
        if (!await repository.consumeAttempt(digest(key))) {
          res.set('Retry-After', '900');
          return res.status(429).json({ error: 'RATE_LIMITED', message: 'Quá nhiều lần thử. Vui lòng thử lại sau 15 phút.' });
        }
      }
      const user = email ? await repository.findUserByEmail(email) : await repository.findUser(username);
      const valid = await verifyPassword(password, user?.passwordHash);
      if (!valid || !usableUser(user)) return res.status(401).json({ error: 'INVALID_CREDENTIALS',
        message: 'Tên đăng nhập, mật khẩu không đúng hoặc tài khoản chưa được kích hoạt.' });
      const value = newToken();
      local.logout(req, res);
      await repository.createSession(digest(value), user, token(req) ? digest(token(req)) : null);
      res.cookie(cookieName, value, { ...cookieOptions, maxAge: sessionMinutes(user) * 60 * 1000 });
      res.json({ user: publicUser(user) });
    } catch (error) { next(error); }
  });
  router.get('/me', requireAuth, (req, res) => res.json({ user: req.user }));
  router.post('/logout', async (req, res, next) => {
    try {
      const isLocal = Boolean(local.find(req));
      if (token(req) && !isLocal) await repository.deleteSession(digest(token(req)));
      local.logout(req, res);
      res.clearCookie(cookieName, cookieOptions);
      res.status(204).end();
    } catch (error) { next(error); }
  });
  function authorizeModule(req, res, next) {
    const module = req.path.split('/')[1];
    if (module === 'stock-adjustments' && /\/(approve|reject)\/?$/.test(req.path) && !['Admin','StoreManager','WarehouseManager'].includes(req.user.role)) {
      return res.status(403).json({ error: 'FORBIDDEN', message: 'Chỉ quản lý được duyệt điều chỉnh.' });
    }
    if (module === 'inventory' && req.method === 'PATCH' && req.user.role !== 'Admin' && !/^\/inventory\/thresholds\/?$/.test(req.path)) {
      return res.status(403).json({ error: 'FORBIDDEN', message: 'Chỉ Admin được cập nhật đơn vị sản phẩm.' });
    }
    if (!canAccessModule(req.user, module, req.method)) return res.status(403).json({ error: 'FORBIDDEN', message: 'Bạn không có quyền thực hiện thao tác này.' });
    if (req.query.storeId !== undefined && !canAccessStore(req.user, Number(req.query.storeId))) {
      return res.status(403).json({ error: 'FORBIDDEN', message: 'Cửa hàng ngoài phạm vi được phân công.' });
    }
    // Mandatory scope for future list queries. Document IDs need SQL-side scope checks too.
    req.storeScope = req.user.role === 'Admin' ? null : req.user.storeId;
    next();
  }
  return { router, requireAuth, protectWrite, authorizeModule };
}
