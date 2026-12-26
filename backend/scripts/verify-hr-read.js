// Read-only HR HTTP verification, with a memory-only local development session.
import assert from 'node:assert/strict';
import sql from 'mssql';
import { readFile, writeFile } from 'node:fs/promises';
import { getDatabaseConfig } from '../src/config/db.js';
import { createEmployeeRepository } from '../src/employees/repository.js';
import { createApp } from '../src/app.js';
import { localNow } from '../src/employees/domain.js';
const test = process.argv.includes('--test');
const database = test ? JSON.parse(await readFile(new URL('../../.work/hr-test-db.json', import.meta.url), 'utf8')).database : 'QuanLyBanHangBI';
assert.ok(database === 'QuanLyBanHangBI' || /^SalesBI_HRTest_\d+$/.test(database));
const pool = await new sql.ConnectionPool({ ...getDatabaseConfig(), database }).connect();
const store = createEmployeeRepository(async () => pool);
const server = createApp({ localAdmin: true, origin: 'http://localhost:5173', employeeStore: store }).listen(0, '127.0.0.1');
await new Promise(resolve => server.once('listening', resolve));
try {
  const base = `http://127.0.0.1:${server.address().port}`;
  const login = await fetch(base + '/api/auth/local-admin', { method: 'POST', headers: { Origin: 'http://localhost:5173', 'Content-Type': 'application/json' }, body: '{}' });
  assert.equal(login.status, 200);
  const cookie = login.headers.getSetCookie().find(value => value.startsWith('salesbi_local_admin=')).split(';')[0];
  const get = path => fetch(base + '/api/employees' + path, { headers: { Cookie: cookie } });
  const profiles = await get(''); assert.equal(profiles.status, 200);
  const count = (await profiles.json()).data.length;
  const options = await get('/options');
  if (!test) assert.ok([200, 503].includes(options.status)); else assert.equal(options.status, 200);
  if (options.status === 200) {
    const from = localNow().slice(0, 8) + '01', to = localNow().slice(0, 10), query = new URLSearchParams({ from, to });
    for (const path of [`/attendance?${query}`, `/leave-requests?${query}`, `/leave-balances?year=${from.slice(0, 4)}`, `/reports/attendance.csv?${query}`]) {
      const response = await get(path); assert.equal(response.status, 200, path); await response.text();
    }
  } else assert.equal((await options.json()).error, 'HR_NOT_READY');
  const receipt = { database, mode: 'read-only', profileCount: count, hrReady: options.status === 200, httpVerified: true, checkedAtUtc: new Date().toISOString() };
  await writeFile(new URL(`../../database/imports/hr-phase1-${test ? 'test' : 'main'}-read-20261119.json`, import.meta.url), JSON.stringify(receipt, null, 2));
  console.log(JSON.stringify(receipt));
} finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); await pool.close(); }
