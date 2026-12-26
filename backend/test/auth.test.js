import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { hashPassword, verifyPassword } from '../src/auth/security.js';
import { canAccessDocument, canAccessStore } from '../src/auth/permissions.js';

test('password hashes use random salt and reject invalid formats', async () => {
  const one = await hashPassword('correct-password');
  const two = await hashPassword('correct-password');
  assert.notEqual(one, two);
  assert.equal(await verifyPassword('correct-password', one), true);
  assert.equal(await verifyPassword('wrong', one), false);
  assert.equal(await verifyPassword('plaintext', 'plaintext'), false);
});

test('login, HttpOnly session, logout revocation, live account checks, RBAC and origin', async () => {
  // Isolated test repository only: never connects to or seeds a SQL database.
  const user = { id: 1, employeeId: 2, name: 'Test', username: 'tester', storeId: 3,
    role: 'Staff', active: true, employeeActive: true, storeActive: true,
    passwordHash: await hashPassword('test-password') };
  const sessions = new Map();
  let allowed = true;
  const repository = {
    async findUser(name) { return name === user.username ? user : null; },
    async consumeAttempt() { return allowed; },
    async createSession(hash, row, old) { sessions.delete(old); sessions.set(hash, row.passwordHash); },
    async findSession(hash) { return sessions.get(hash) === user.passwordHash ? user : null; },
    async deleteSession(hash) { sessions.delete(hash); },
  };
  const warehouseStore = { async inventory() { return { data: [], total: 0 }; } };
  const server = createApp({ repository, warehouseStore, reportStore:{async options(){return {stores:[],categories:[]};}}, origin: 'http://localhost:5173' }).listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const send = (path, body, cookie, origin = 'http://localhost:5173') => fetch(base + path, {
    ...(body !== undefined ? { method: 'POST', body: JSON.stringify(body) } : {}),
    headers: { 'Content-Type': 'application/json', Origin: origin, ...(cookie ? { Cookie: cookie } : {}) },
  });
  const credentials = { username: 'tester', password: 'test-password' };
  async function login() {
    const response = await send('/api/auth/login', credentials);
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.equal(data.user.role, user.role);
    assert.equal('passwordHash' in data.user, false);
    assert.equal('active' in data.user, false);
    const header = response.headers.get('set-cookie');
    assert.match(header, /HttpOnly/i); assert.match(header, /SameSite=Strict/i);
    assert.match(header, /Max-Age=28800(?:;|$)/);
    return header.split(';')[0];
  }
  try {
    assert.equal((await send('/api/products')).status, 401);
    assert.equal((await send('/api/auth/login', credentials, null, 'https://evil.example')).status, 403);
    assert.equal((await send('/api/auth/login', { username: "' OR 1=1", password: 'x' })).status, 400);
    assert.equal((await send('/api/auth/login', { ...credentials, password: 'wrong' })).status, 401);
    assert.equal((await send('/api/auth/login', { ...credentials, username: 'unknown' })).status, 401);
    user.active = false; assert.equal((await send('/api/auth/login', credentials)).status, 401); user.active = true;
    user.employeeActive = false; assert.equal((await send('/api/auth/login', credentials)).status, 401); user.employeeActive = true;
    user.role = 'Unconfigured'; assert.equal((await send('/api/auth/login', credentials)).status, 401); user.role = 'Staff';
    allowed = false; assert.equal((await send('/api/auth/login', credentials)).status, 429); allowed = true;
    const cookie = await login();
    assert.equal((await send('/api/auth/me', undefined, cookie)).status, 200);
    assert.equal((await send('/api/products', {}, cookie)).status, 403);
    assert.equal((await send('/api/inventory?storeId=4', undefined, cookie)).status, 403);
    assert.equal((await send('/api/inventory?storeId=3', undefined, cookie)).status, 200);
    assert.equal((await send('/api/stock-adjustments/1/approve', {}, cookie)).status, 403);
    user.role = 'StoreManager';
    assert.equal((await send('/api/reports', undefined, cookie)).status, 200);
    assert.equal((await send('/api/stock-adjustments/1/approve', {}, cookie)).status, 400);
    user.role = 'Admin';
    assert.equal((await send('/api/products', {}, cookie)).status, 400); // CRUD exists; empty product body is invalid.
    assert.equal((await send('/api/sales', {}, cookie)).status, 400);
    assert.equal((await send('/api/stock-adjustments/1/approve', {}, cookie)).status, 400);
    user.active = false; assert.equal((await send('/api/auth/me', undefined, cookie)).status, 401); user.active = true;
    user.role = 'Staff';
    assert.equal((await send('/api/auth/logout', {}, cookie)).status, 204);
    assert.equal((await send('/api/auth/me', undefined, cookie)).status, 401);
    const nextCookie = await login();
    user.passwordHash = await hashPassword('changed-password');
    assert.equal((await send('/api/auth/me', undefined, nextCookie)).status, 401);
  } finally { await new Promise(resolve => server.close(resolve)); }
});

test('store and document scope denies cross-store and unassigned employee', () => {
  const staff = { role: 'Staff', employeeId: 2, storeId: 3 };
  assert.equal(canAccessStore(staff, 4), false);
  assert.equal(canAccessStore({ ...staff, storeId: null }, 3), false);
  assert.equal(canAccessDocument(staff, { storeId: 3, employeeId: 9 }, { write: true }), false);
  assert.equal(canAccessDocument(staff, { storeId: 3, employeeId: 2 }, { write: true }), true);
  assert.equal(canAccessDocument(staff, { storeId: 3 }, { approve: true }), false);
  assert.equal(canAccessDocument({ ...staff, role: 'StoreManager' }, { storeId: 4 }, { approve: true }), false);
  assert.equal(canAccessDocument({ ...staff, role: 'Admin' }, { storeId: 3 }, { write: true }), true);
  assert.equal(canAccessDocument({ ...staff, role: 'Admin' }, { storeId: 4 }, { approve: true }), true);
});

test('SQL failure returns safe 503 and production session cookie is Secure', async () => {
  const user = { id: 1, employeeId: 2, name: 'Test', username: 'tester', role: 'Admin',
    storeId: null, active: true, employeeActive: true, passwordHash: await hashPassword('test-password') };
  let fail = false;
  const repository = {
    async consumeAttempt() { if (fail) throw new Error('SQL password=secret'); return true; },
    async findUser() { return user; }, async createSession() {},
  };
  const server = createApp({ repository, secure: true, origin: 'https://sales.example' }).listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const url = `http://127.0.0.1:${server.address().port}/api/auth/login`;
  const options = { method: 'POST', headers: { Origin: 'https://sales.example', 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'tester', password: 'test-password' }) };
  try {
    const response = await fetch(url, options);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('set-cookie'), /^__Host-salesbi_session=/);
    assert.match(response.headers.get('set-cookie'), /; Secure/);
    assert.match(response.headers.get('set-cookie'), /Max-Age=2592000(?:;|$)/);
    fail = true;
    const unavailable = await fetch(url, options);
    assert.equal(unavailable.status, 503);
    assert.ok(!(await unavailable.text()).includes('secret'));
  } finally { await new Promise(resolve => server.close(resolve)); }
});
