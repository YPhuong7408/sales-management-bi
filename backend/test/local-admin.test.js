import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { createLocalAdmin } from '../src/auth/local-admin.js';
import { request as httpRequest } from 'node:http';

test('local Admin works without SQL, logout stays signed out, remote requests are rejected', async () => {
  let sqlCalls = 0;
  const repository = { async findSession() { sqlCalls++; throw new Error('No SQL for local access'); } };
  const accountStore = { async list() { return []; } };
  const server = createApp({ repository, accountStore, localAdmin: true, origin: 'http://localhost:5173' }).listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const send = (path, body, cookie, headers = {}) => fetch(base + path, { method: body === undefined ? 'GET' : 'POST',
    headers: { Origin: 'http://localhost:5173', 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...headers },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const cookieFrom = (res, name) => res.headers.getSetCookie().find(value => value.startsWith(`${name}=`)).split(';')[0];
  try {
    assert.equal((await (await send('/api/auth/mode')).json()).localAdmin, true);
    assert.equal((await send('/api/auth/me')).status, 401);
    assert.equal((await send('/api/auth/local-admin', {}, null, { Origin: 'https://evil.example' })).status, 403);
    const remoteHostStatus = await new Promise((resolve, reject) => {
      const req = httpRequest({ hostname: '127.0.0.1', port: server.address().port,
        path: '/api/auth/local-admin', method: 'POST',
        headers: { Host: 'evil.example', Origin: 'http://localhost:5173', 'Content-Type': 'application/json' } },
      res => { res.resume(); res.on('end', () => resolve(res.statusCode)); });
      req.on('error', reject); req.end('{}');
    });
    assert.equal(remoteHostStatus, 404);
    assert.equal((await send('/api/auth/local-admin', {}, null, { 'X-Forwarded-For': '198.51.100.1' })).status, 404);
    const login = await send('/api/auth/local-admin', {});
    assert.equal(login.status, 200);
    const data = await login.json(); assert.equal(data.user.role, 'Admin'); assert.equal(data.user.localAdmin, true);
    assert.equal(data.user.employeeId, null);
    const cookie = cookieFrom(login, 'salesbi_local_admin');
    assert.equal((await send('/api/auth/me', undefined, cookie)).status, 200);
    assert.equal((await send('/api/accounts', undefined, cookie)).status, 200);
    const logout = await send('/api/auth/logout', {}, cookie);
    assert.equal(logout.status, 204);
    const signedOut = cookieFrom(logout, 'salesbi_local_signed_out');
    assert.equal((await send('/api/auth/me', undefined, cookie)).status, 401);
    assert.equal((await (await send('/api/auth/mode', undefined, signedOut)).json()).signedOut, true);
    assert.equal((await send('/api/auth/local-admin', {}, signedOut)).status, 401);
    assert.equal((await send('/api/auth/local-admin', { resume: true }, signedOut)).status, 200);
    assert.equal(sqlCalls, 0);
  } finally { await new Promise(resolve => server.close(resolve)); }
});

test('local Admin cannot run in production or through a forwarded connection', () => {
  const req = { socket: { remoteAddress: '127.0.0.1' }, hostname: 'localhost', headers: {} };
  assert.equal(createLocalAdmin({ enabled: true, secure: true }).allowed(req), false);
  assert.equal(createLocalAdmin({ enabled: false }).allowed(req), false);
  const initial = process.env.NODE_ENV;
  try {
    process.env.NODE_ENV = 'production';
    assert.equal(createLocalAdmin({ enabled: true }).allowed(req), false);
  } finally {
    if (initial === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = initial;
  }
  assert.equal(createLocalAdmin({ enabled: true }).allowed({ ...req, socket: { remoteAddress: '192.0.2.1' } }), false);
});
