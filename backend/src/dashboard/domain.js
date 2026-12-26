export const dashboardError = code => Object.assign(new Error(code), { code });
export function dashboardFilters(query, user, now = new Date()) {
  const today = new Date(now.getTime() + 7 * 3600000).toISOString().slice(0, 10);
  const validDate = value => typeof value === 'string' && /^20\d{2}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
  const from = query.from ?? today.slice(0, 8) + '01', to = query.to ?? today;
  if (!validDate(from) || !validDate(to) || from > to || (Date.parse(to) - Date.parse(from)) / 86400000 > 765) throw dashboardError('DASHBOARD_FILTER');
  const group = query.group ?? 'day';
  if (!['day', 'month'].includes(group)) throw dashboardError('DASHBOARD_FILTER');
  let storeId = null;
  if (query.storeId !== undefined && query.storeId !== '') {
    if (typeof query.storeId !== 'string' || !/^[1-9]\d*$/.test(query.storeId) || !Number.isSafeInteger(Number(query.storeId))) throw dashboardError('DASHBOARD_FILTER');
    storeId = Number(query.storeId);
  }
  if (!['Admin', 'StoreManager', 'Staff', 'WarehouseManager', 'WarehouseStaff'].includes(user?.role)) throw dashboardError('DASHBOARD_FORBIDDEN');
  const isCentral = ['WarehouseManager', 'WarehouseStaff'].includes(user.role);
  if (isCentral) {
    if (storeId !== null) throw dashboardError('DASHBOARD_FORBIDDEN');
  } else if (user.role !== 'Admin') {
    if (!Number.isSafeInteger(user.storeId) || user.storeId < 1 || (storeId !== null && storeId !== user.storeId)) throw dashboardError('DASHBOARD_FORBIDDEN');
    storeId = user.storeId;
  }
  return { from, to, group, storeId,
    start: new Date(`${from}T00:00:00+07:00`), end: new Date(Date.parse(`${to}T00:00:00+07:00`) + 86400000) };
}
export function fillTrend(rows, { from, to, group }) {
  const map = new Map(rows.map(row => [row.period, row]));
  const cursor = new Date(`${group === 'month' ? from.slice(0, 7) + '-01' : from}T00:00:00Z`), result = [];
  while (cursor.toISOString().slice(0, 10) <= to) {
    const period = cursor.toISOString().slice(0, group === 'month' ? 7 : 10);
    result.push(map.get(period) ?? { period, revenue: '0.00', orders: 0 });
    if (group === 'month') cursor.setUTCMonth(cursor.getUTCMonth() + 1); else cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return result;
}
export function stockLevel(available, minimum) {
  if (minimum === null) return 'unconfigured';
  return available <= minimum ? 'red' : available <= Math.ceil(minimum * 1.2) ? 'yellow' : 'green';
}
