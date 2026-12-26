import test from 'node:test';
import assert from 'node:assert/strict';
import { request as httpRequest } from 'node:http';
import { createApp } from '../src/app.js';
import { hashPassword } from '../src/auth/security.js';

test('email login accepts Vite same-origin fallback ports and rejects mismatched origins', async () => {
  const user = { id: 1, employeeId: 1, role: 'Staff', name: 'TEST', storeId: 1, active: true,
    employeeActive: true, storeActive: true, adminProvisioned: true, email: 'test@example.invalid',
    passwordHash: await hashPassword('test-only-password') };
  let logins = 0;
  const repository = {
    async consumeAttempt() { return true; }, async findUserByEmail() { return user; },
    async createSession() { logins++; },
  };
  const server = createApp({ repository, origin: 'http://localhost:5173' }).listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  function login(host, origin, extra = {}) {
    return new Promise((resolve, reject) => {
      const request = httpRequest({ hostname: '127.0.0.1', port: server.address().port, path: '/api/auth/login', method: 'POST',
        headers: { Host: host, Origin: origin, 'Content-Type': 'application/json', ...extra } }, response => {
        response.resume(); response.on('end', () => resolve(response.statusCode));
      });
      request.on('error', reject);
      request.end(JSON.stringify({ email: user.email, password: 'test-only-password' }));
    });
  }
  try {
    assert.equal(await login('127.0.0.1:5174', 'http://127.0.0.1:5174'), 200);
    assert.equal(await login('localhost:5175', 'http://localhost:5175'), 200);
    assert.equal(await login('127.0.0.1:5174', 'https://evil.example'), 403);
    assert.equal(await login('127.0.0.1:5174', 'http://127.0.0.1:5175'), 403);
    assert.equal(await login('evil.example', 'http://evil.example'), 403);
    assert.equal(await login('127.0.0.1:5174', 'http://127.0.0.1:5174', { 'X-Forwarded-For': '198.51.100.1' }), 403);
    assert.equal(logins, 2);
  } finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
});

test('production requires its configured origin even for loopback hosts', async () => {
  const server = createApp({ secure: true, origin: 'https://sales.example' }).listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/auth/login`, {
      method: 'POST', headers: { Origin: `http://127.0.0.1:${server.address().port}`, 'Content-Type': 'application/json' }, body: '{}',
    });
    assert.equal(response.status, 403);
  } finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
});
