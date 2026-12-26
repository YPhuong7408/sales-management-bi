import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { normalizeEmail } from '../src/auth/email-routes.js';
import { createMailer } from '../src/auth/mailer.js';
import { digest, hashPassword } from '../src/auth/security.js';

test('email normalization and SMTP configuration fail closed', () => {
  assert.equal(normalizeEmail(' Employee+tag@Example.com '), 'employee+tag@example.com');
  for (const email of ['x\r\n@example.com', 'a..b@example.com', 'a@-example.com', 'x', null, {}, 'a@ex..com']) assert.equal(normalizeEmail(email), null);
  assert.throws(() => createMailer({}).assertReady());
  const config = { SMTP_HOST: 'smtp.example.com', SMTP_USER: 'test', SMTP_PASSWORD: 'test',
    MAIL_FROM: 'sender@example.com', APP_ORIGIN: 'https://sales.example', SMTP_PORT: '587' };
  assert.doesNotThrow(() => createMailer(config).assertReady());
  assert.throws(() => createMailer({ ...config, APP_ORIGIN: 'http://evil.example' }).assertReady());
  assert.throws(() => createMailer({ ...config, MAIL_FROM: 'sender@example.com\r\nBcc: other@example.com' }).assertReady());
});

test('public signup disabled; admin-issued account can login and reset through email', async () => {
  let clock = Date.now();
  const account = { id: 1, username: 'staff', email: 'staff@example.com', adminProvisioned: true,
    emailVerifiedAt: null, passwordHash: await hashPassword('issued-password'), employeeId: 2,
    storeId: 3, role: 'Staff', active: true, employeeActive: true, storeActive: true, name: 'Test' };
  const tokens = new Map(); const sessions = new Map(); const messages = [];
  let smtpFailure = false; let configured = true;
  const repository = {
    async consumeAttempt() { return true; }, async findUser() { return null; },
    async findUserByEmail(email) { return email === account.email ? account : null; },
    async createSession(hash, row) { sessions.set(hash, row.passwordHash); },
    async findSession(hash) { return sessions.get(hash) === account.passwordHash ? account : null; },
    async deleteSession(hash) { sessions.delete(hash); },
  };
  // Isolated contract model only, no SQL writes and no real emails.
  const emailStore = {
    async issue(data) {
      if (data.purpose !== 'Reset' || data.email !== account.email || !account.active) return false;
      tokens.set(data.hash, { ...data, expires: clock + 1800000, state: 'Pending', currentHash: account.passwordHash }); return true;
    },
    async delivery(hash, sent) {
      const row = tokens.get(hash);
      if (sent) for (const other of tokens.values()) if (other !== row && other.state === 'Sent') other.used = true;
      row.state = sent ? 'Sent' : 'Failed';
    },
    async consume({ hash, purpose, passwordHash }) {
      const row = tokens.get(hash);
      if (!row || purpose !== 'Reset' || row.used || row.state !== 'Sent' || row.expires <= clock || row.currentHash !== account.passwordHash) return false;
      row.used = true; account.passwordHash = passwordHash; sessions.clear(); return true;
    },
  };
  const mailer = {
    assertReady() { if (!configured) throw new Error('SMTP_NOT_CONFIGURED'); },
    async send(message) { messages.push(message); if (smtpFailure) throw new Error('SMTP secret'); },
  };
  const server = createApp({ repository, emailStore, mailer, origin: 'http://localhost:5173' }).listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const send = (path, body, cookie) => fetch(`${base}/api/auth/${path}`, { method: body === undefined ? 'GET' : 'POST',
    headers: { Origin: 'http://localhost:5173', 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  try {
    for (const path of ['register','verify-email','resend-verification']) {
      assert.equal((await send(path, { email: account.email, password: 'test-password' })).status, 404);
    }
    assert.equal(messages.length, 0);
    const login = await send('login', { email: account.email, password: 'issued-password' });
    assert.equal(login.status, 200);
    const cookie = login.headers.get('set-cookie').split(';')[0];
    assert.equal((await send('me', undefined, cookie)).status, 200);
    const unknown = await send('forgot-password', { email: 'unknown@example.com' });
    const known = await send('forgot-password', { email: account.email });
    const generic = await unknown.json(); assert.deepEqual(await known.json(), generic);
    const expired = messages.at(-1).token; clock += 1800001;
    assert.equal((await send('reset-password', { token: expired, password: 'replacement-password' })).status, 400);
    await send('forgot-password', { email: account.email });
    const token = messages.at(-1).token;
    assert.equal(tokens.has(token), false); assert.equal(tokens.has(digest(token)), true);
    assert.equal((await send('reset-password', { token, password: 'short' })).status, 400);
    const simultaneous = await Promise.all([send('reset-password', { token, password: 'replacement-password' }), send('reset-password', { token, password: 'replacement-password' })]);
    assert.deepEqual(simultaneous.map(r => r.status).sort(), [200,400]);
    assert.equal((await send('me', undefined, cookie)).status, 401);
    assert.equal((await send('login', { email: account.email, password: 'issued-password' })).status, 401);
    assert.equal((await send('login', { email: account.email, password: 'replacement-password' })).status, 200);
    smtpFailure = true;
    const fail = await send('forgot-password', { email: account.email }); assert.deepEqual(await fail.json(), generic);
    const failed = messages.at(-1).token;
    assert.equal((await send('reset-password', { token: failed, password: 'replacement-password' })).status, 400);
    configured = false;
    const unavailable = await send('forgot-password', { email: account.email });
    assert.equal(unavailable.status, 503);
    assert.equal((await unavailable.json()).error, 'EMAIL_NOT_CONFIGURED');
    assert.equal((await send('forgot-password', { email: 'unknown@example.com' })).status, 503);
  } finally { await new Promise(resolve => server.close(resolve)); }
});
