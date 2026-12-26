import test from 'node:test';
import assert from 'node:assert/strict';
import { integer } from '../src/warehouse/domain.js';
import { createApp } from '../src/app.js';

test('warehouse filters validate integer identifiers without supplier CRUD helpers', () => {
  assert.equal(integer('0', 0), 0);
  assert.throws(() => integer('1.0'));
});

test('warehouse HTTP routes enforce authentication, validation and action error mapping', async () => {
  const user = { id: 1, role: 'Admin', employeeId: 1, storeId: 1, storeActive: true, active: true, employeeActive: true };
  const warehouseStore = {
    async movements(actor, filters) {
      assert.equal(actor.id, user.id);
      assert.equal(filters.warehouseId, 1);
      assert.equal(filters.productId, 2);
      if (actor.role === 'Staff') throw Object.assign(new Error(), {code:'WAREHOUSE_NOT_FOUND'});
      return {data:[],page:filters.page,pageSize:filters.pageSize,hasNext:false};
    },
    async warehouses() { return []; }, async inventory() { return { data: [], total: 0 }; },
    async threshold() {}, async unit() {},
  };
  const purchaseStore = { async options() { return { warehouses: [], employees: [], products: [] }; } };
  const server = createApp({ origin: 'http://localhost:5173', repository: { async findSession() { return user; } }, warehouseStore, purchaseStore }).listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const call = (path, method = 'GET', data) => fetch(base + path, {
    method, headers: { Cookie: `salesbi_session=${'a'.repeat(64)}`, Origin: 'http://localhost:5173', 'Content-Type': 'application/json' },
    ...(method === 'GET' ? {} : { body: JSON.stringify(data ?? {}) }),
  });
  try {
    assert.equal((await fetch(base + '/warehouses')).status, 401);
    assert.equal((await call('/warehouses')).status, 200);
    assert.equal((await call('/inventory?alert=bad')).status, 400);
    assert.equal((await call('/inventory?alert=expiring')).status, 200);
    assert.equal((await call('/inventory?alert=expired')).status, 200);
    assert.equal((await call('/inventory?pageSize=101')).status, 400);
    assert.equal((await fetch(base + '/inventory/movements?warehouseId=1&productId=2')).status, 401);
    assert.equal((await call('/inventory/movements?warehouseId=1&productId=2')).status, 200);
    assert.equal((await call('/inventory/movements?warehouseId=1&productId=2&kind=PURCHASE_IN')).status, 200);
    for (const query of ['warehouseId=0&productId=2','warehouseId=1&productId=2&kind=invalid','warehouseId=1&productId=2&lotId=-1','warehouseId=1&productId=2&pageSize=101']) {
      assert.equal((await call('/inventory/movements?'+query)).status, 400);
    }
    assert.equal((await call('/purchases', 'POST', {})).status, 400);
    assert.equal((await call('/purchases/options')).status, 200);
    user.role = 'StoreManager';
    assert.equal((await call('/inventory/thresholds', 'PATCH', { warehouseId: 2, productId: 1, minimum: 5, maximum: 50 })).status, 200);
    assert.equal((await call('/inventory/products/1/unit', 'PATCH', { unit: 'Lon' })).status, 403);
    user.role = 'WarehouseManager'; user.storeId = null; user.location = 'Central'; user.warehouseId = 1; user.warehouseActive = true;
    assert.equal((await call('/inventory/thresholds', 'PATCH', { warehouseId: 1, productId: 1, minimum: 10, maximum: 100 })).status, 200);
    assert.equal((await call('/inventory/products/1/unit', 'PATCH', { unit: 'Lon' })).status, 403);
    user.role = 'Staff'; user.storeId = 1; user.location = 'Branch'; user.warehouseId = 2;
    assert.equal((await call('/purchases/options')).status, 403);
    assert.equal((await call('/purchases', 'POST', {})).status, 403);
    assert.equal((await call('/inventory/movements?warehouseId=1&productId=2')).status, 404);
    assert.equal((await call('/warehouses/1', 'PATCH', { name: 'TEST' })).status, 403);
    assert.equal((await call('/inventory/thresholds', 'PATCH', {})).status, 403);
    assert.equal((await call('/suppliers', 'POST', {})).status, 403);
  } finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
});
