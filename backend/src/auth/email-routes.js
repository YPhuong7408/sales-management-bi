import express from 'express';
import { emailRepository } from './email-repository.js';
import { createMailer } from './mailer.js';
import { digest, newToken, hashPassword } from './security.js';

export function normalizeEmail(value) {
  if (typeof value !== 'string') return null;
  const email = value.trim().toLowerCase();
  if (email.length > 254 || !/^[a-z0-9.!#$%&'*+\/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.[a-z]{2,63}$/.test(email)) return null;
  const [local, domain] = email.split('@');
  if (local.length > 64 || local.startsWith('.') || local.endsWith('.') || local.includes('..') ||
    domain.split('.').some(label => !label || label.length > 63 || label.startsWith('-') || label.endsWith('-'))) return null;
  return email;
}
const passwordValid = value => typeof value === 'string' && value.length >= 12 && value.length <= 128;
const tokenValid = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const accepted = { message: 'Nếu email thuộc tài khoản hợp lệ, bạn sẽ nhận được liên kết đặt lại mật khẩu. Nếu chưa nhận được, hãy kiểm tra thư rác và thử lại sau.' };

export function createEmailRoutes({ repository, emailStore = emailRepository, mailer = createMailer() }) {
  const router = express.Router();
  async function limit(req, res, scope, email = '') {
    // All email operations share an IP budget, including token guessing.
    for (const key of [`email-ip:${req.ip}`, `${scope}:${email}`]) {
      if (!await repository.consumeAttempt(digest(key))) {
        res.set('Retry-After', '900');
        res.status(429).json({ error: 'RATE_LIMITED', message: 'Quá nhiều yêu cầu. Vui lòng thử lại sau 15 phút.' });
        return false;
      }
    }
    return true;
  }
  function issue(purpose) {
    return async (req, res, next) => {
      try {
        const email = normalizeEmail(req.body?.email);
        if (!email) {
          return res.status(400).json({ error: 'VALIDATION_ERROR', message: 'Nhập email đăng nhập hợp lệ.' });
        }
        if (!await limit(req, res, `email-${purpose}`, email)) return;
        // Configuration is checked for every address, not just existing staff/accounts.
        try { mailer.assertReady(); }
        catch { return res.status(503).json({ error: 'EMAIL_NOT_CONFIGURED', message: 'Chưa cấu hình dịch vụ gửi email. Vui lòng liên hệ Admin để thiết lập email đặt lại mật khẩu.' }); }
        const raw = newToken();
        const hash = digest(raw);
        const eligible = await emailStore.issue({ email, purpose, hash });
        if (eligible) {
          try {
            await mailer.send({ to: email, purpose, token: raw });
            await emailStore.delivery(hash, true);
          } catch {
            await emailStore.delivery(hash, false).catch(() => {});
            console.error('Không hoàn tất gửi email xác thực. Kiểm tra dịch vụ gửi thư.');
            // Same response for unknown/eligible addresses; never leak membership on SMTP failure.
          }
        }
        res.status(202).json(accepted);
      } catch (error) { next(error); }
    };
  }
  router.all(['/register', '/resend-verification', '/verify-email'], (_req, res) => {
    res.status(404).json({ error: 'REGISTRATION_DISABLED', message: 'Tài khoản do Admin cấp. Vui lòng liên hệ Admin.' });
  });
  router.post('/forgot-password', issue('Reset'));
  function consume(purpose) {
    return async (req, res, next) => {
      try {
        const { token, password } = req.body ?? {};
        if (!tokenValid(token) || !passwordValid(password)) {
          return res.status(400).json({ error: 'VALIDATION_ERROR', message: 'Liên kết hoặc mật khẩu không hợp lệ (12–128 ký tự).' });
        }
        if (!await limit(req, res, 'email-consume', digest(token))) return;
        const changed = await emailStore.consume({ hash: digest(token), purpose,
          passwordHash: await hashPassword(password) });
        if (!changed) return res.status(400).json({ error: 'INVALID_TOKEN',
          message: 'Liên kết đã hết hạn, đã sử dụng hoặc hồ sơ không còn phù hợp. Vui lòng yêu cầu liên kết mới.' });
        res.json({ message: 'Đã đặt lại mật khẩu và thu hồi các phiên cũ. Vui lòng đăng nhập lại.' });
      } catch (error) { next(error); }
    };
  }
  router.post('/reset-password', consume('Reset'));
  return router;
}
