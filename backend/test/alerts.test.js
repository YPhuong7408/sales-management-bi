import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateInventoryAlerts, buildPushNotifications, answerAssistantQuestion, getUpcomingEvents } from '../src/alerts/domain.js';
import { createApp } from '../src/app.js';

test('auto mode assigns high dynamic threshold for fast movers and low threshold for slow movers', () => {
  const rows = [
    { warehouseId: 2, warehouseName: 'CN01', productId: 1, sku: 'MILK-PACK', name: 'Sữa tươi lốc 4 hộp', category: 'Sữa tươi', unit: 'Lốc', usable: 40, minimum: 20, configured: true, avgDailySales: 200, recent7Daily: 210, prevDaily: 195 },
    { warehouseId: 2, warehouseName: 'CN01', productId: 2, sku: 'POWDER-CAN', name: 'Sữa bột lon 900g', category: 'Sữa bột', unit: 'Lon', usable: 6, minimum: 20, configured: true, avgDailySales: 0.35, recent7Daily: 0.35, prevDaily: 0.35 },
  ];
  const now = new Date('2026-12-21T03:00:00Z');
  const auto = evaluateInventoryAlerts({ rows, mode: 'auto', leadTimeDays: 1, safetyDays: 2, now });
  const fast = auto.items.find(i => i.sku === 'MILK-PACK');
  const slow = auto.items.find(i => i.sku === 'POWDER-CAN');
  assert.equal(fast.velocityClass, 'Bán nhanh');
  assert.equal(slow.velocityClass, 'Bán chậm');
  assert.ok(fast.effectiveThreshold >= 500, 'Fast mover should have high dynamic threshold');
  assert.ok(slow.effectiveThreshold <= 5, 'Slow mover should have low dynamic threshold');
  assert.equal(fast.alertLevel, 'red');
  assert.equal(slow.alertLevel, 'green');

  const fixed = evaluateInventoryAlerts({ rows, mode: 'fixed', customThreshold: 20, now });
  assert.equal(fixed.items.find(i => i.sku === 'POWDER-CAN').effectiveThreshold, 20);
  assert.equal(fixed.items.find(i => i.sku === 'POWDER-CAN').alertLevel, 'red');

  const upcoming = getUpcomingEvents(now, 30);
  assert.equal(upcoming[0].code, 'NOEL');
  assert.equal(upcoming[0].daysUntil, 3);
});

test('proactive push notifications and assistant respond grounded in holiday + trend + SQL rows', () => {
  const rows = [
    { warehouseId: 2, warehouseName: 'CN01', productId: 3, sku: 'CHOCO', name: 'Sữa socola Giáng sinh', category: 'Sữa trái cây', unit: 'Lốc', usable: 5, minimum: 10, configured: true, avgDailySales: 10, recent7Daily: 14, prevDaily: 9 },
  ];
  const trends = [{ id: 1, title: 'Viral sữa chuối & socola', keywords: ['socola', 'chuối'], multiplier: 1.5, durationDays: 30, active: true, note: 'Test trend' }];
  const now = new Date('2026-12-21T03:00:00Z');
  const evaluated = evaluateInventoryAlerts({ rows, mode: 'auto', trends, now });
  const pushes = buildPushNotifications({ evaluated, trends, now });
  assert.ok(pushes.some(p => p.type === 'holiday' && p.title.includes('Giáng sinh')));
  assert.ok(pushes.some(p => p.type === 'trend' && p.title.includes('Viral sữa chuối')));

  const ans = answerAssistantQuestion({ question: 'Dạo này có mùa lễ hay xu hướng gì sắp tới không?', evaluated, trends, sourceLabel: 'Test', now });
  assert.ok(ans.answer.includes('Giáng sinh'));
  assert.ok(ans.answer.includes('Viral sữa chuối'));
});

test('alerts HTTP routes enforce auth and manager-only trend mutations', async () => {
  let role = 'Staff';
  const alertStore = {
    listTrends() { return []; },
    addTrend(t) { return { id: 9, ...t }; },
    toggleTrend() { return { id: 9, active: false }; },
    deleteTrend() { return true; },
    async evaluate() { return { mode: 'auto', summary: { total: 0, red: 0, yellow: 0, green: 0 }, items: [] }; },
    async push() { return { notifications: [], summary: {} }; },
    async ask(_u, { question }) { return { answer: `Echo: ${question}`, recommended: [] }; },
  };
  const server = createApp({
    origin: 'http://localhost:5173',
    repository: { async findSession() { return { id: 1, employeeId: 1, storeId: 2, role, active: true, employeeActive: true, storeActive: true }; } },
    alertStore,
  }).listen(0, '127.0.0.1');
  await new Promise(r => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}/api/alerts`;
  const call = (p, m = 'GET', body) => fetch(base + p, {
    method: m,
    headers: { Cookie: `salesbi_session=${'a'.repeat(64)}`, Origin: 'http://localhost:5173', 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  try {
    assert.equal((await fetch(base + '/push')).status, 401);
    assert.equal((await call('/inventory?mode=auto')).status, 200);
    assert.equal((await call('/push')).status, 200);
    assert.equal((await call('/assistant', 'POST', { question: 'Sắp tới có lễ gì?' })).status, 200);
    assert.equal((await call('/trends', 'POST', { title: 'Sữa chuối', keywords: 'chuối' })).status, 403);
    role = 'StoreManager';
    assert.equal((await call('/trends', 'POST', { title: 'Sữa chuối', keywords: 'chuối', multiplier: 1.5, durationDays: 30 })).status, 201);
  } finally { server.closeAllConnections(); await new Promise(r => server.close(r)); }
});

test('assistant prioritizes expiry, scopes suggestions, handles unknown products and empty warehouses',()=>{
  const rows=[
    {warehouseCode:'CN01',sku:'VM-REF-001',name:'Sữa chua',usable:1,unit:'hộp',avgDailySales:5,expiringQuantity:2,expiredQuantity:1},
    {warehouseCode:'CN02',sku:'VNM0022',name:'Sữa tươi',usable:0,unit:'hộp',avgDailySales:1,expiringQuantity:0,expiredQuantity:0}
  ];
  const evaluated=evaluateInventoryAlerts({rows});
  const ask=question=>answerAssistantQuestion({question,evaluated,usedSimulation:true});
  assert.match(ask('co hang sap het han o cn01?').answer,/Sắp hết hạn 2/);
  assert.match(ask('CN02 nên nhập gì').answer,/Chưa ghi nhận/);
  assert.match(ask('VM-REF-999').answer,/Chưa tìm thấy/);
  const a=ask('Top 1 nên nhập gì tại CN01?');
  assert.equal(a.recommended.length,1);
  assert.match(a.answer,/ước tính mô phỏng/);
  assert.doesNotMatch(a.answer,/CN02|\*\*/);
  assert.ok(a.sections.every(s=>s.title&&s.lines.length));
  assert.match(ask('VNM0022 còn bao nhiêu').answer,/Chưa ghi nhận/);
});
