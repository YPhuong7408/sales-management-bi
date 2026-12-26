import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { verifyPassword } from '../src/auth/security.js';

test('only Admin provisions Staff/StoreManager/Admin; protected Admin cannot change', async () => {
  let role = 'Staff'; let created; let updated;
  const repository = { async findSession() { return { id: 1, employeeId: 1, name: 'Test', active: true,
    employeeActive: true, storeActive: true, storeId: 3, role }; } };
  const accountStore = {
    async list() { return [{ id: 1, email: 'admin@example.com', role: 'Admin', permanentAdmin: true }]; },
    async stores() { return [{ id: 3, name: 'Store' }]; },
    async createStore(data) { assert.equal(data.name, 'Chi nhánh mới'); return 4; },
    async create(data) { created = data; return 2; },
    async update(id, data) {
      if (id === 1) throw Object.assign(new Error('protected'), { code: 'PERMANENT_ADMIN' });
      updated = { id, ...data };
    },
  };
  const server = createApp({ repository, accountStore, origin: 'http://localhost:5173' }).listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}/api/accounts`;
  const send = (path = '', method = 'GET', body, authenticated = true) => fetch(base + path, { method,
    headers: { Origin: 'http://localhost:5173', 'Content-Type': 'application/json',
      ...(authenticated ? { Cookie: `salesbi_session=${'a'.repeat(64)}` } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const data = { employeeId: 42, storeId: 3, email: 'Employee@Example.com', role: 'Staff', password: 'initial-password' };
  try {
    assert.equal((await send('', 'GET', undefined, false)).status, 401);
    assert.equal((await send()).status, 403);
    role = 'StoreManager'; assert.equal((await send('', 'POST', data)).status, 403);
    role = 'Admin'; assert.equal((await send()).status, 200);
    assert.equal((await send('/options')).status, 404);
    assert.equal((await send('/stores')).status, 200);
    assert.equal((await send('/stores', 'POST', { name: '  Chi nhánh mới  ', address: '' })).status, 201);
    assert.equal((await send('', 'POST', { ...data, employeeId: null })).status, 400);
    assert.equal((await send('', 'POST', { ...data, storeId: null })).status, 400);
    assert.equal((await send('', 'POST', { ...data, role: 'Admin', storeId: null })).status, 201);
    assert.equal(created.role, 'Admin'); assert.equal(created.storeId, null);
    assert.equal((await send('', 'POST', { ...data, role: 'WarehouseStaff', storeId: null })).status, 201);
    assert.equal(created.role, 'WarehouseStaff'); assert.equal(created.storeId, null);
    assert.equal((await send('', 'POST', { ...data, role: 'WarehouseManager', storeId: null })).status, 201);
    assert.equal(created.role, 'WarehouseManager'); assert.equal(created.storeId, null);
    assert.equal((await send('', 'POST', { ...data, role: 'WarehouseStaff', storeId: 3 })).status, 400);
    assert.equal((await send('', 'POST', { ...data, role: 'Admin', storeId: -1 })).status, 400);
    assert.equal((await send('', 'POST', { ...data, role: 'Unknown' })).status, 400);
    const response = await send('', 'POST', data); assert.equal(response.status, 201);
    assert.equal(created.email, 'employee@example.com'); assert.equal(created.role, 'Staff');
    assert.equal(created.storeId, 3);
    assert.equal(created.employeeId, 42); assert.equal('name' in created, false);
    assert.equal(await verifyPassword(data.password, created.passwordHash), true);
    assert.equal('passwordHash' in await response.json(), false);
    assert.equal((await send('/1', 'PATCH', { active: false })).status, 409);
    assert.equal((await send('/1', 'DELETE', {})).status, 405);
    assert.equal((await send('/2', 'PATCH', { role: 'Admin' })).status, 200);
    assert.deepEqual(updated, { id: 2, role: 'Admin' });
    assert.equal((await send('/2', 'PATCH', { permanentAdmin: false })).status, 400);
    assert.equal((await send('/2', 'PATCH', { role: 'StoreManager' })).status, 200);
    assert.deepEqual(updated, { id: 2, role: 'StoreManager' });
    assert.equal((await send('/2', 'PATCH', { active: false })).status, 200);
    assert.equal(updated.active, false);
    assert.equal((await send('/2', 'PATCH', { storeId: 4 })).status, 200);
    assert.equal(updated.storeId, 4);
  } finally { await new Promise(resolve => server.close(resolve)); }
});
