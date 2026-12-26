import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

test('health DB handles configuration errors, connection failures and retries', async () => {
  for (const [overrides, expected] of [
    [{ DB_USER: '', DB_PASSWORD: '' }, 'DB_CONFIG_ERROR'],
    [{ DB_PORT: 'invalid' }, 'DB_CONFIG_ERROR'],
    [{ DB_PORT: '1' }, 'DB_UNAVAILABLE'],
  ]) {
    const child = spawn(process.execPath, ['src/index.js'], {
      cwd: fileURLToPath(new URL('../', import.meta.url)),
      env: {
        ...process.env, PORT: '0', DB_SERVER: '127.0.0.1',
        DB_NAME: 'SalesManagementBI', DB_USER: 'test-user',
        DB_PASSWORD: 'test-secret', ...overrides,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    child.stdout.on('data', chunk => { output += chunk; });
    child.stderr.resume();
    const exited = once(child, 'exit');
    try {
      let port;
      for (let i = 0; i < 100; i++) {
        port = output.match(/localhost:(\d+)/)?.[1];
        if (port) break;
        await delay(50);
      }
      assert.ok(port, 'server started');
      const base = `http://localhost:${port}`;
      assert.equal((await fetch(`${base}/api/health`)).status, 200);
      const results = await Promise.all(Array.from({ length: 3 }, () => fetch(`${base}/api/health/db`)));
      for (const response of results) {
        assert.equal(response.status, 503);
        assert.equal(response.headers.get('cache-control'), 'no-store');
        const body = await response.json();
        assert.equal(body.error, expected);
        assert.ok(!JSON.stringify(body).includes('test-secret'));
      }
      const retry = await fetch(`${base}/api/health/db`);
      assert.equal((await retry.json()).error, expected);
      assert.equal((await fetch(`${base}/api/products`)).status, 401);
      assert.equal((await fetch(`${base}/unknown`)).status, 404);
    } finally {
      child.kill();
      await exited;
    }
  }
});
