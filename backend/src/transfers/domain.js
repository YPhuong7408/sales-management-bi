import { integer, text, token, version } from '../warehouse/domain.js';

export function transferError(code = 'TRANSFER_VALIDATION') {
  return Object.assign(new Error(code), { code });
}

export function requestDraft(body, editing = false) {
  if (!body || !Array.isArray(body.items) || body.items.length < 1 || body.items.length > 50) throw transferError();
  const items = body.items.map(item => ({ productId: integer(item?.productId), quantity: integer(item?.quantity, 1, 1000000) }));
  if (new Set(items.map(item => item.productId)).size !== items.length) throw transferError();
  return {
    warehouseId: integer(body.warehouseId), employeeId: body.employeeId == null ? null : integer(body.employeeId),
    clientToken: token(body.clientToken), version: editing ? version(body.version) : null,
    note: text(body.note ?? '', 500), items: items.sort((a, b) => a.productId - b.productId),
  };
}

export function actionBody(body, action) {
  if (!body) throw transferError();
  const reason = text(body.reason ?? '', 1000, ['cancel', 'reject', 'incident', 'resolve'].includes(action));
  let items = [];
  if (['receive', 'incident'].includes(action)) {
    if (!Array.isArray(body.items) || !body.items.length || body.items.length > 500) throw transferError();
    items = body.items.map(item => {
      const quantity = integer(item?.quantity, 0, 1000000);
      const damagedQuantity = integer(item?.damagedQuantity ?? 0, 0, quantity);
      return { lotId: integer(item?.lotId), productId: integer(item?.productId), quantity, damagedQuantity };
    }).sort((a, b) => a.lotId - b.lotId);
    if (new Set(items.map(item => item.lotId)).size !== items.length) throw transferError();
  }
  return {
    clientToken: token(body.clientToken), version: version(body.version),
    employeeId: body.employeeId == null ? null : integer(body.employeeId), reason,
    evidence: text(body.evidence ?? '', 1000), items,
  };
}

export function listFilters(query, kind) {
  const states = kind === 'requests'
    ? ['', 'Draft', 'Submitted', 'Approved', 'Fulfilled', 'Rejected', 'Cancelled']
    : ['', 'Draft', 'Approved', 'Shipping', 'Incident', 'Received', 'Cancelled'];
  const status = query.status ?? '';
  if (!states.includes(status)) throw transferError();
  const start = localBoundary(query.from);
  const end = localBoundary(query.to, true);
  if (start && end && start >= end) throw transferError();
  return {
    page: integer(query.page ?? 1, 1, 1000000), pageSize: integer(query.pageSize ?? 20, 1, 100), status,
    search: text(query.search ?? '', 160), warehouseId: query.warehouseId ? integer(query.warehouseId) : null, start, end,
  };
}

function localBoundary(value, end = false) {
  if (value === undefined || value === '') return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw transferError();
  const calendar = new Date(value + 'T00:00:00Z');
  if (!Number.isFinite(calendar.getTime()) || calendar.toISOString().slice(0, 10) !== value || value < '1900-01-01') throw transferError();
  const boundary = new Date(value + 'T00:00:00+07:00');
  if (end) boundary.setTime(boundary.getTime() + 86400000);
  return boundary;
}
