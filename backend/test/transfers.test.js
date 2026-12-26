import test from 'node:test';
import assert from 'node:assert/strict';
import { requestDraft, actionBody, listFilters } from '../src/transfers/domain.js';
import { createApp } from '../src/app.js';

const draft = { warehouseId: 2, clientToken: 'a'.repeat(24), items: [{ productId: 1, quantity: 5 }] };
const action = { version: 'a'.repeat(16), clientToken: 'b'.repeat(24) };
test('transfer validation rejects duplicate products/lots, fractional quantities and incomplete actions', () => {
  assert.equal(requestDraft(draft).items[0].quantity, 5);
  for (const items of [[], [{ productId: 1, quantity: 0 }], [{ productId: 1, quantity: 1.5 }], Array(51).fill(draft.items[0]), [draft.items[0], draft.items[0]]]) {
    assert.throws(() => requestDraft({ ...draft, items }));
  }
  const lot = { lotId: 1, productId: 1, quantity: 5, damagedQuantity: 0 };
  assert.equal(actionBody({ ...action, items: [lot] }, 'receive').items[0].quantity, 5);
  assert.throws(() => actionBody({ ...action, items: [lot, lot] }, 'receive'));
  assert.throws(() => actionBody({ ...action, items: [{ ...lot, damagedQuantity: 6 }] }, 'incident'));
  assert.throws(() => actionBody(action, 'cancel'));
  assert.throws(() => actionBody(action, 'resolve'));
  assert.throws(() => listFilters({ status: 'Completed' }, 'transfers'));
  assert.throws(() => listFilters({ pageSize: 101 }, 'requests'));
  assert.throws(() => listFilters({ from: '2026-02-30' }, 'requests'));
  assert.throws(() => listFilters({ from: '2026-11-20', to: '2026-11-19' }, 'requests'));
  const range = listFilters({ from: '2026-11-17', to: '2026-11-17' }, 'requests');
  assert.equal(range.start.toISOString(), '2026-11-16T17:00:00.000Z');
  assert.equal(range.end.toISOString(), '2026-11-17T17:00:00.000Z');
});

test('transfer endpoints validate actions, preserve authenticated actor and safely map conflicts', async () => {
  const user = { id: 2, employeeId: 2, role: 'Staff', name: 'TEST', storeId: 2, storeActive: true, employeeActive: true, active: true };
  let captured;
  const transferStore = {
    async options() { return { warehouses: [], employees: [] }; },
    async list(actor, kind, filters) { captured = { actor, kind, filters }; return { data: [], total: 0 }; },
    async saveRequest() { return 1; }, async getRequest() { return { id: 1 }; }, async getTransfer() { return { id: 2 }; },
    async transferAction() { throw Object.assign(new Error(), { number: 55209 }); },
    async requestAction() { throw Object.assign(new Error(), { number: 55203 }); },
  };
  const server = createApp({ origin: 'http://localhost:5173', repository: { async findSession() { return user; } }, transferStore }).listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const call = (path, method = 'GET', body) => fetch(base + path, { method,
    headers: { Cookie: `salesbi_session=${'c'.repeat(64)}`, Origin: 'http://localhost:5173', 'Content-Type': 'application/json' },
    ...(method === 'GET' ? {} : { body: JSON.stringify(body ?? {}) }) });
  try {
    assert.equal((await fetch(base + '/transfers')).status, 401);
    assert.equal((await call('/stock-requests?status=Submitted')).status, 200);
    assert.equal(captured.actor.id, 2); assert.equal(captured.filters.status, 'Submitted');
    assert.equal((await call('/stock-requests', 'POST', draft)).status, 201);
    assert.equal((await call('/stock-requests', 'POST', { ...draft, items: [] })).status, 400);
    assert.equal((await call('/stock-requests/1/submit', 'POST', action)).status, 403);
    assert.equal((await call('/transfers/2/receive', 'POST', { ...action, items: [{ lotId: 1, productId: 1, quantity: 1 }] })).status, 409);
    assert.equal((await call('/transfers/2/receive', 'POST', action)).status, 400);
    assert.equal((await call('/transfers/2/resolve', 'POST', action)).status, 400);
    assert.equal((await call('/transfers?status=Unknown')).status, 400);
    assert.equal((await call('/transfers?storeId=1')).status, 403);
  } finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
});
