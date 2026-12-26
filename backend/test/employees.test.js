import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateAttendance, summarize, shiftBody, schedule, attendanceBody, filters } from '../src/employees/domain.js';
import { createApp } from '../src/app.js';

test('attendance derives configurable grace, breaks, overtime, overnight and empty denominators', () => {
  const rule = shiftBody({ name: 'Night', start: '22:00', end: '06:00', breakMinutes: 30, lateGrace: 5, earlyGrace: 10, overtimeMinimum: 20, active: true });
  const times = schedule('2026-11-18', rule);
  assert.deepEqual(times, { startAt: '2026-11-18T22:00:00', endAt: '2026-11-19T06:00:00' });
  const base = { ...times, rule, employeeId: 1, day: '2026-11-18', inAt: '2026-11-18T22:05:00', outAt: '2026-11-19T06:30:00' };
  let row = calculateAttendance(base, '2026-11-19T12:00:00');
  assert.deepEqual([row.workMinutes, row.overtimeMinutes, row.lateMinutes], [475, 25, 0]);
  row = calculateAttendance({ ...base, inAt: '2026-11-18T22:06:00', outAt: '2026-11-19T05:49:00' }, '2026-11-19T12:00:00');
  assert.deepEqual([row.lateMinutes, row.earlyMinutes, row.overtimeMinutes], [6, 11, 0]);
  assert.equal(row.status, 'Đi trễ, Về sớm');
  assert.equal(calculateAttendance({ ...base, inAt: null, outAt: null }, '2026-11-19T07:00:00').status, 'Vắng mặt');
  assert.equal(calculateAttendance({ ...base, inAt: null, outAt: null }, '2026-11-18T21:00:00').status, 'Chưa chấm công');
  assert.equal(summarize([]).attendanceRate, null);
  const leave = calculateAttendance({ ...base, leaveApproved: true }, '2026-11-19T12:00:00');
  assert.equal(summarize([leave]).attendanceRate, null); assert.equal(leave.workMinutes, 0);
  assert.throws(() => attendanceBody({ absent: false, inAt: '2026-02-30T08:00', outAt: '2026-03-01T09:00' }));
  assert.throws(() => filters({ from: '2026-01-01', to: '2026-05-01' }));
  assert.throws(() => shiftBody({ name: 'bad', start: '08:00', end: '08:00', breakMinutes: 0, lateGrace: 0, earlyGrace: 0, overtimeMinimum: 0, active: true }));
});
test('employees HTTP enforces role scope and keeps out-of-scope HR endpoints unmounted', async () => {
  let current = { id: 2, employeeId: 2, storeId: 1, role: 'Staff', active: true, employeeActive: true, storeActive: true };
  const store = { async employees(actor) { return [{ id: actor.employeeId, role: actor.role }]; } };
  const server = createApp({ origin: 'http://localhost:5173', repository: { async findSession() { return current; } }, employeeStore: store }).listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}/api/employees`;
  const send = (path = '', method = 'GET', body) => fetch(base + path, { method, headers: { Cookie: `salesbi_session=${'a'.repeat(64)}`, Origin: 'http://localhost:5173', 'Content-Type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  try {
    assert.equal((await fetch(base)).status, 401);
    assert.equal((await send()).status, 403);
    for (const removed of ['/options', '/attendance', '/reports/attendance.csv']) assert.equal((await send(removed)).status, 403);
    for (const removed of ['/shifts', '/assignments', '/leave-requests']) assert.equal((await send(removed, 'POST', {})).status, 403);
    current = { id: 3, employeeId: 3, storeId: null, location: 'Central', warehouseId: 1, warehouseActive: true, role: 'WarehouseManager', active: true, employeeActive: true };
    assert.equal((await send()).status, 403);
    current = { id: 4, employeeId: 4, storeId: 1, role: 'StoreManager', active: true, employeeActive: true, storeActive: true };
    assert.deepEqual((await (await send()).json()).data, [{ id: 4, role: 'StoreManager' }]);
    assert.equal((await send('/leave-requests', 'POST', {})).status, 501);
    current = { id: 1, employeeId: 1, storeId: null, role: 'Admin', active: true, employeeActive: true };
    assert.deepEqual((await (await send()).json()).data, [{ id: 1, role: 'Admin' }]);
  } finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
});
