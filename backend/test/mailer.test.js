import test from 'node:test';
import assert from 'node:assert/strict';
import { createMailer } from '../src/auth/mailer.js';

test('reset mail uses configured frontend port, TLS, HTML and plain text without passwords', async () => {
  let options, mail, verified = false;
  const mailer = createMailer({ SMTP_HOST: 'smtp.example.com', SMTP_PORT: '587', SMTP_SECURE: 'false',
    SMTP_USER: 'sender', SMTP_PASSWORD: 'smtp-secret', MAIL_FROM: 'sender@example.com',
    APP_ORIGIN: 'http://127.0.0.1:5174', NODE_ENV: 'development' }, config => {
    options = config;
    return { async verify() { verified = true; }, async sendMail(value) { mail = value; return { accepted: [value.to] }; } };
  });
  await mailer.verify(); assert.equal(verified, true);
  const token = 'a'.repeat(64);
  await mailer.send({ to: 'staff@example.com', purpose: 'Reset', token });
  assert.equal(options.requireTLS, true); assert.equal(options.logger, false);
  assert.match(mail.text, new RegExp(`http://127.0.0.1:5174/#/reset-password\\?token=${token}`));
  assert.ok(mail.html.includes('Đặt mật khẩu mới')); assert.ok(mail.html.includes('30 phút'));
  assert.ok(!JSON.stringify(mail).includes('smtp-secret'));
  await assert.rejects(mailer.send({ to: 'staff@example.com', purpose: 'Reset', token: 'invalid' }));
});
