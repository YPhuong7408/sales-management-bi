// Page visibility is a UI policy; API authorization remains enforced on server.
const common = ['dashboard', 'products', 'categories', 'customers',
  'warehouses', 'purchases', 'sales', 'inventory'];
const centralCommon = ['dashboard', 'products', 'categories', 'warehouses', 'purchases', 'inventory'];
const pagesByRole = {
  Admin: [...common, 'vouchers', 'employees', 'stores', 'reports', 'settings'],
  StoreManager: [...common, 'employees', 'reports'],
  Staff: common,
  WarehouseManager: [...centralCommon, 'reports'],
  WarehouseStaff: centralCommon,
};
export const canViewPage = (user, page) => {
  if (user?.location === 'Central' && user.role !== 'Admin' && ['sales', 'customers', 'employees', 'stores', 'settings'].includes(page)) return false;
  if (user?.location === 'Central' && !['Admin', 'WarehouseManager'].includes(user.role) && page === 'reports') return false;
  return pagesByRole[user?.role]?.includes(page) ?? false;
};
export function purchaseRoute(hash) {
  const [path, query = ''] = hash.replace(/^#\//, '').split('?');
  if (path === 'stock-requests') return { page: 'purchases', view: 'branch' };
  if (path === 'transfers') return { page: 'purchases', view: 'receipts' };
  const requested = new URLSearchParams(query).get('view');
  return { page: path || 'dashboard', view: ['branch', 'receipts', 'central'].includes(requested) ? requested : 'branch' };
}
