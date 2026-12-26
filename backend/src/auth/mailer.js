import nodemailer from 'nodemailer';

export function createMailer(env = process.env, transportFactory = nodemailer.createTransport) {
  let transport;
  function configuration() {
    const port = Number(env.SMTP_PORT || 587);
    if (!env.SMTP_HOST || !env.SMTP_USER || !env.SMTP_PASSWORD ||
      !/^[^\s<>@,;]+@[^\s<>@,;]+\.[^\s<>@,;]+$/.test(env.MAIL_FROM ?? '') ||
      !Number.isInteger(port) || port < 1 || port > 65535 ||
      !['true', 'false'].includes(env.SMTP_SECURE ?? 'false')) throw new Error('SMTP_NOT_CONFIGURED');
    let base;
    try { base = new URL(env.APP_ORIGIN); } catch { throw new Error('INVALID_MAIL_ORIGIN'); }
    if (base.username || base.password || base.pathname !== '/' || base.search || base.hash ||
      (base.protocol !== 'https:' && !(env.NODE_ENV !== 'production' && base.protocol === 'http:' &&
        ['localhost', '127.0.0.1'].includes(base.hostname)))) throw new Error('INVALID_MAIL_ORIGIN');
    return { port, base };
  }
  function getTransport() {
    const { port } = configuration();
    transport ??= transportFactory({ host: env.SMTP_HOST, port,
      secure: env.SMTP_SECURE === 'true', requireTLS: env.SMTP_SECURE !== 'true',
      auth: { user: env.SMTP_USER, pass: env.SMTP_PASSWORD },
      connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 15000,
      logger: false, debug: false, disableFileAccess: true, disableUrlAccess: true });
    return transport;
  }
  return {
    assertReady() { configuration(); },
    async verify() { await getTransport().verify(); },
    async send({ to, purpose, token }) {
      const { base } = configuration();
      if (!['Reset', 'Verify'].includes(purpose) || !/^[a-f0-9]{64}$/.test(token)) throw new Error('INVALID_MAIL_REQUEST');
      const verify = purpose === 'Verify';
      base.hash = `/${verify ? 'verify-email' : 'reset-password'}?token=${token}`;
      const result = await getTransport().sendMail({ from: env.MAIL_FROM, to,
        subject: verify ? 'Sales BI — Xác nhận email đăng ký' : 'Sales BI — Đặt lại mật khẩu',
        html: `<div lang="vi" style="font-family:Arial,sans-serif;max-width:560px;line-height:1.6;color:#18243b"><h2>${verify ? 'Xác nhận email' : 'Đặt lại mật khẩu'}</h2><p>Hệ thống quản lý bán hàng — Đồ án mô phỏng.</p><p>Bạn vừa yêu cầu ${verify ? 'xác nhận email' : 'đặt lại mật khẩu'}. Bấm nút bên dưới để tiếp tục:</p><p><a href="${base.href.replaceAll('&', '&amp;').replaceAll('\"', '&quot;')}" style="display:inline-block;padding:12px 20px;background:#1020b5;color:white;border-radius:8px">${verify ? 'Xác nhận email' : 'Đặt mật khẩu mới'}</a></p><p>Liên kết có hạn ${verify ? '24 giờ' : '30 phút'} và chỉ dùng một lần. Không chia sẻ liên kết này.</p><p>Nếu bạn không yêu cầu, hãy bỏ qua email; mật khẩu hiện tại vẫn được giữ nguyên.</p></div>`,
        text: `${verify ? 'Xác nhận email để kích hoạt tài khoản' : 'Đặt lại mật khẩu của bạn'}:\n${base.href}\n\nLiên kết có hạn ${verify ? '24 giờ' : '30 phút'} và chỉ dùng một lần. Nếu bạn không yêu cầu, hãy bỏ qua email này. Không chia sẻ liên kết.`,
      });
      if (!result.accepted?.length) throw new Error('MAIL_NOT_ACCEPTED');
    },
  };
}
