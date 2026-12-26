import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';

test('product reads require auth, validate filters and return decimal strings safely', async () => {
  let calls = 0;
  const productStore = {
    async list(filters) {
      calls++;
      assert.deepEqual(filters, { search: "%'", categoryId: 2, page: 1, pageSize: 20, group: '', brand: '', priceStatus: '', active: '' });
      return { data: [{ id: 1, price: '219361.00' }], pagination: { page: 1, pageSize: 20, total: 1 } };
    },
    async categories() { return [{ id: 2, name: 'Nhóm' }]; },
  };
  const server = createApp({ localAdmin: true, productStore }).listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    assert.equal((await fetch(base + '/api/products')).status, 401);
    const login = await fetch(base + '/api/auth/local-admin', { method: 'POST',
      headers: { Origin: 'http://localhost:5173', 'Content-Type': 'application/json' }, body: '{}' });
    assert.equal(login.status, 200);
    const headers = { Cookie: login.headers.getSetCookie().map(c => c.split(';')[0]).join('; ') };
    for (const query of ['page=0', 'pageSize=101', 'categoryId=x', 'search=a&search=b', 'brand=x&brand=y', 'priceStatus=bad', 'active=2']) {
      assert.equal((await fetch(base + '/api/products?' + query, { headers })).status, 400);
    }
    assert.equal(calls, 0);
    const response = await fetch(base + '/api/products?' + new URLSearchParams({ search: "% '".replace(' ', ''), categoryId: '2' }), { headers });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).data[0].price, '219361.00');
    assert.equal((await (await fetch(base + '/api/categories', { headers })).json()).data.length, 1);
    productStore.list = async () => { throw new Error('password=hidden'); };
    const failed = await fetch(base + '/api/products', { headers });
    assert.equal(failed.status, 503);
    assert.ok(!(await failed.text()).includes('hidden'));
  } finally { await new Promise(resolve => server.close(resolve)); }
});

test('category CRUD is Admin-only, validates names and maps conflicts', async () => {
  const user = { id: 1, employeeId: 1, role: 'Admin', active: true, employeeActive: true, name: 'Test' };
  const saved = [];
  const productStore = {
    async saveCategory(id, body) { saved.push({ id, ...body }); return id ?? 22; },
    async deleteCategory(id) {
      if (id === 1) throw Object.assign(new Error(), { code: 'CATEGORY_IN_USE' });
      if (id === 2) throw Object.assign(new Error(), { code: 'CATEGORY_NOT_FOUND' });
    },
    async categories() { return []; },
  };
  const server = createApp({ origin: 'http://localhost:5173', repository: { async findSession() { return user; } }, productStore }).listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const send = (path, method, body) => fetch(base + '/api/categories' + path, { method,
    headers: { Origin: 'http://localhost:5173', 'Content-Type': 'application/json', Cookie: `salesbi_session=${'a'.repeat(64)}` },
    ...(method === 'GET' ? {} : { body: JSON.stringify(body ?? {}) }) });
  try {
    const body = { name: ' Loại ', mainGroup: ' Nhóm ' };
    assert.equal((await send('', 'POST', body)).status, 201);
    assert.deepEqual(saved[0], { id: null, name: 'Loại', mainGroup: 'Nhóm' });
    assert.equal((await send('/22', 'PATCH', body)).status, 200);
    assert.equal((await send('/bad', 'DELETE')).status, 400);
    assert.equal((await send('', 'POST', { name: '' })).status, 400);
    assert.equal((await send('/1', 'DELETE')).status, 409);
    assert.equal((await send('/2', 'DELETE')).status, 404);
    assert.equal((await send('/22', 'DELETE')).status, 204);
    productStore.saveCategory = async () => { throw Object.assign(new Error(), { code: 'CATEGORY_CONFLICT' }); };
    assert.equal((await send('', 'POST', body)).status, 409);
    for (const role of ['Staff', 'StoreManager']) {
      Object.assign(user, { role, storeId: 1, storeActive: true });
      assert.equal((await send('', 'POST', body)).status, 403);
      assert.equal((await send('/22', 'PATCH', body)).status, 403);
      assert.equal((await send('/22', 'DELETE')).status, 403);
      assert.equal((await send('', 'GET')).status, 200);
    }
  } finally { await new Promise(resolve => server.close(resolve)); }
});
