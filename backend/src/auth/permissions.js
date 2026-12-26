const centralRoles = ['WarehouseManager', 'WarehouseStaff'];
const allStaffRoles = ['Admin', 'StoreManager', 'Staff', ...centralRoles];
const isCentralActor = user => centralRoles.includes(user?.role) || (user?.location === 'Central' && user?.role !== 'Admin');

export function canAccessStore(user, storeId) {
  return Number.isSafeInteger(storeId) && storeId > 0 &&
    (user.role === 'Admin' || user.storeId === storeId);
}
export function canAccessModule(user, module, method) {
  if (!allStaffRoles.includes(user?.role)) return false;
  if (module === 'vouchers') return user.role === 'Admin';
  const read = ['GET', 'HEAD'].includes(method);
  if (module === 'purchases') return user.role === 'Admin' || isCentralActor(user);
  if (module === 'alerts') return true;
  if (module === 'supply-workflow') return true;
  if (module === 'reports') return ['Admin', 'StoreManager', 'WarehouseManager'].includes(user.role);
  if (isCentralActor(user) && ['sales', 'customers', 'employees', 'stores', 'accounts', 'roles'].includes(module)) return false;
  if (module === 'dashboard') return read;
  if (user.role === 'Admin') return ['products','categories','stores','customers',
    'employees','accounts','roles','reports','sales','stock-adjustments','inventory','warehouses','stock-requests','transfers'].includes(module);
  if (['stock-requests', 'transfers'].includes(module)) return true; // Each document action checks its persisted warehouse scope.
  if (module === 'warehouses') return read;
  if (['products', 'categories', 'stores'].includes(module)) return read || user.role === 'Admin';
  if (module === 'customers') return read || method === 'POST' || user.role === 'Admin';
  if (module === 'employees') return user.role === 'StoreManager'; // Staff cannot access personnel management, including direct API calls.
  if (['accounts', 'roles'].includes(module)) return user.role === 'Admin';
  if (['sales', 'stock-adjustments'].includes(module)) return read || user.role !== 'Admin';
  if (module === 'inventory') return read || (method === 'PATCH' && ['StoreManager', 'WarehouseManager'].includes(user.role));
  return false;
}
// Future document repositories must load store/creator from SQL, never trust client IDs.
export function canAccessDocument(user, document, { write = false, approve = false } = {}) {
  if (!canAccessStore(user, document.storeId)) return false;
  if (user.role === 'Admin') return true;
  if (approve) return ['StoreManager', 'WarehouseManager'].includes(user.role);
  if (!write) return true;
  return ['StoreManager', 'WarehouseManager'].includes(user.role) ||
    (['Staff', 'WarehouseStaff'].includes(user.role) && document.employeeId === user.employeeId);
}
