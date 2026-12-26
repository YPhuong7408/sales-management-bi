import test from 'node:test';
import assert from 'node:assert/strict';
import { canViewPage, purchaseRoute } from '../../frontend/src/navigation.mjs';
import { canAccessModule } from '../src/auth/permissions.js';

test('navigation hides personnel management from Staff and keeps role-specific menus aligned', () => {
  for (const role of ['Admin', 'StoreManager', 'Staff']) {
    const user = { role };
    assert.equal(canViewPage(user, 'employees'), role !== 'Staff');
    for (const method of ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']) {
      assert.equal(canAccessModule(user, 'employees', method), role !== 'Staff');
    }
    assert.equal(canViewPage(user, 'settings'), role === 'Admin');
    assert.equal(canViewPage(user, 'stores'), role === 'Admin');
    assert.equal(canViewPage(user, 'reports'), role !== 'Staff');
    for (const page of ['dashboard', 'sales', 'purchases', 'inventory', 'customers']) assert.equal(canViewPage(user, page), true);
    assert.equal(canViewPage(user, 'suppliers'), false);
    assert.equal(canAccessModule(user, 'suppliers', 'GET'), false);
    assert.equal(canAccessModule(user, 'purchases', 'POST'), role === 'Admin');
  }
  for (const role of ['WarehouseManager', 'WarehouseStaff']) {
    const user = { role, location: 'Central' };
    assert.equal(canViewPage(user, 'purchases'), true);
    assert.equal(canViewPage(user, 'inventory'), true);
    assert.equal(canViewPage(user, 'reports'), role === 'WarehouseManager');
    assert.equal(canAccessModule(user, 'purchases', 'POST'), true);
    assert.equal(canAccessModule(user, 'reports', 'GET'), role === 'WarehouseManager');
    for (const page of ['sales', 'customers', 'employees', 'stores', 'settings']) {
      assert.equal(canViewPage(user, page), false);
      assert.equal(canAccessModule(user, page, 'GET'), false);
    }
  }
  assert.equal(canViewPage({ role: 'Unknown' }, 'employees'), false);
  assert.equal(canViewPage({ role: 'Staff' }, 'unknown'), false);
});
test('central warehouse requests and receipts are nested under the purchases module', () => {
  for (const role of ['Admin','StoreManager','Staff','WarehouseManager','WarehouseStaff']) {
    assert.equal(canViewPage({role},'stock-requests'),false);
    assert.equal(canViewPage({role},'transfers'),false);
    assert.equal(canViewPage({role},'purchases'),true);
  }
  assert.deepEqual(purchaseRoute('#/stock-requests'),{page:'purchases',view:'branch'});
  assert.deepEqual(purchaseRoute('#/transfers'),{page:'purchases',view:'receipts'});
  assert.deepEqual(purchaseRoute('#/purchases?view=receipts'),{page:'purchases',view:'receipts'});
  assert.deepEqual(purchaseRoute('#/purchases?view=central'),{page:'purchases',view:'central'});
  assert.deepEqual(purchaseRoute('#/purchases?view=legacy'),{page:'purchases',view:'branch'});
  assert.deepEqual(purchaseRoute('#/purchases?view=invalid'),{page:'purchases',view:'branch'});
});
