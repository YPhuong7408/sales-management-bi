import { randomBytes, scrypt as derive, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';
const scrypt = promisify(derive);
const scryptOptions = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
export const digest = value => createHash('sha256').update(value).digest('hex');
export async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const key = await scrypt(password, salt, 64, scryptOptions);
  return `scrypt$${salt}$${key.toString('hex')}`;
}
export async function verifyPassword(password, encoded) {
  const match = /^scrypt\$([a-f0-9]{32})\$([a-f0-9]{128})$/.exec(encoded ?? '');
  // Perform the same expensive derivation for unknown users and unsupported hashes.
  const key = await scrypt(password, match?.[1] ?? '00000000000000000000000000000000', 64, scryptOptions);
  return Boolean(match) && timingSafeEqual(key, Buffer.from(match[2], 'hex'));
}
export const newToken = () => randomBytes(32).toString('hex');
// Admin remembers this browser; employees/managers keep an eight-hour work session.
export const sessionMinutes = user => user.role === 'Admin' ? 30 * 24 * 60 : 8 * 60;
export function publicUser(row) {
  return { id: row.id, username: row.username, employeeId: row.employeeId,
    name: row.name, storeId: row.storeId, role: row.role,...(row.location?{location:row.location,warehouseId:row.warehouseId}: {}) };
}
export const CENTRAL_ROLES = ['WarehouseManager', 'WarehouseStaff'];
export const BRANCH_ROLES = ['StoreManager', 'Staff'];
export const ALL_ROLES = ['Admin', ...BRANCH_ROLES, ...CENTRAL_ROLES];

export function usableUser(user) {
  if (!user || !user.active || !user.employeeActive) return false;
  if (user.email && !user.adminProvisioned && !user.emailVerifiedAt) return false;
  if (!ALL_ROLES.includes(user.role)) return false;
  if (user.role === 'Admin') return true;
  if (CENTRAL_ROLES.includes(user.role)) {
    return user.location === 'Central' && user.storeId === null &&
      Number.isSafeInteger(user.warehouseId) && user.warehouseId > 0 && Boolean(user.warehouseActive);
  }
  return user.location !== 'Central' && user.storeId !== null && Boolean(user.storeActive);
}
