import express from 'express';
import { normalizeEmail } from '../auth/email-routes.js';
import { hashPassword } from '../auth/security.js';
import { accountRepository } from './repository.js';

export function createAccountsRouter({ accountStore = accountRepository } = {}) {
  const router = express.Router();
  router.use((req, res, next) => {
    if (req.user.role !== 'Admin') return res.status(403).json({ error: 'FORBIDDEN', message: 'Chỉ Admin được quản lý tài khoản.' });
    next();
  });
  router.get('/', async (_req, res, next) => {
    try { res.json({ data: await accountStore.list() }); } catch (error) { next(error); }
  });
  router.get('/stores', async (_req, res, next) => {
    try { res.json({ data: await accountStore.stores() }); } catch (error) { next(error); }
  });
  router.post('/stores', async (req, res, next) => {
    try {
      const { name, address = '' } = req.body ?? {};
      if (typeof name !== 'string' || !name.trim() || name.trim().length > 150 || typeof address !== 'string' || address.trim().length > 255) {
        return res.status(400).json({ error: 'VALIDATION_ERROR', message: 'Nhập tên chi nhánh (tối đa 150 ký tự) và địa chỉ (tối đa 255 ký tự).' });
      }
      res.status(201).json({ id: await accountStore.createStore({ name: name.trim(), address: address.trim() }), message: 'Đã tạo chi nhánh.' });
    } catch (error) { next(error); }
  });
  const allowedRoles = ['Admin', 'Staff', 'StoreManager', 'WarehouseManager', 'WarehouseStaff'];
  const centralRoles = ['WarehouseManager', 'WarehouseStaff'];
  router.post('/', async (req, res, next) => {
    try {
      const { employeeId, storeId, password, role } = req.body ?? {};
      const email = normalizeEmail(req.body?.email);
      const validStore = (role === 'Admin' && (storeId === null || storeId === undefined)) ||
        (centralRoles.includes(role) && (storeId === null || storeId === undefined)) ||
        (['StoreManager','Staff'].includes(role) && Number.isSafeInteger(storeId) && storeId > 0 && storeId <= 2147483647);
      if (!email || !Number.isSafeInteger(employeeId) || employeeId < 1 || employeeId > 2147483647 || !validStore ||
        !allowedRoles.includes(role) || typeof password !== 'string' || password.length < 12 || password.length > 128) {
        return res.status(400).json({ error: 'VALIDATION_ERROR', message: 'Chọn nhân viên, nhập email hợp lệ, chọn vị trí/chi nhánh và mật khẩu 12–128 ký tự.' });
      }
      const id = await accountStore.create({ employeeId, storeId: storeId ?? null, email, role, passwordHash: await hashPassword(password) }, req.user);
      res.status(201).json({ id, message: 'Đã cấp tài khoản. Hãy bàn giao mật khẩu ban đầu qua kênh nội bộ.' });
    } catch (error) { next(error); }
  });
  router.patch('/:id', async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      const body = req.body ?? {};
      if (!Number.isSafeInteger(id) || id < 1 || !Object.keys(body).length ||
        Object.keys(body).some(key => !['role', 'active', 'storeId'].includes(key)) ||
        (body.storeId !== undefined && body.storeId !== null && (!Number.isSafeInteger(body.storeId) || body.storeId < 1)) ||
        (body.role !== undefined && !allowedRoles.includes(body.role)) ||
        (body.active !== undefined && typeof body.active !== 'boolean')) {
        return res.status(400).json({ error: 'VALIDATION_ERROR', message: 'Chỉ được cập nhật vai trò, chi nhánh/kho tổng hoặc trạng thái hợp lệ.' });
      }
      await accountStore.update(id, body, req.user);
      res.json({ message: 'Đã cập nhật tài khoản và thu hồi các phiên cũ.' });
    } catch (error) { next(error); }
  });
  // Keep personnel/account history. Staff accounts are locked instead of deleted.
  router.delete('/:id', (_req, res) => res.status(405).json({ error: 'DELETE_DISABLED', message: 'Không xóa tài khoản. Hãy khóa tài khoản khi nhân viên ngừng làm việc.' }));
  router.use((error, _req, res, next) => {
    const codes = { ACCOUNT_NOT_FOUND: [404, 'Không tìm thấy tài khoản.'],
      PERMANENT_ADMIN: [409, 'Tài khoản Admin thường trực được bảo vệ; không thể khóa hoặc đổi quyền.'],
      ACCOUNT_CONFLICT: [409, 'Email hoặc nhân viên đã có tài khoản.'],
      INVALID_EMPLOYEE: [400, 'Nhân viên không tồn tại hoặc đã nghỉ việc.'],
      INVALID_ROLE: [400, 'Vai trò chưa được cấu hình. Liên hệ quản trị viên hệ thống.'] };
    codes.INVALID_STORE = [400, 'Chi nhánh không tồn tại hoặc đã ngừng hoạt động.'];
    codes.ADMIN_NOT_READY = [409, 'Cần mở khóa tài khoản và bảo đảm hồ sơ nhân sự đang hoạt động trước khi cấp quyền Admin.'];
    codes.DB_TARGET_NOT_READY = [503, 'Chưa nối module Phân quyền với database tiếng Việt QuanLyBanHangBI. Cần hoàn tất cấu hình dữ liệu để lưu tài khoản.'];
    codes.AUTH_SCHEMA_NOT_READY = [503, 'Database chưa có đủ cấu trúc tài khoản và phân quyền. Cần áp dụng gói cập nhật dữ liệu đã chuẩn bị.'];
    const mapped = codes[error.code];
    if (!mapped) return next(error);
    res.status(mapped[0]).json({ error: error.code, message: mapped[1] });
  });
  return router;
}

export function createStoresRouter({ accountStore = accountRepository } = {}) {
  const router = express.Router();
  router.get('/', async (req, res, next) => {
    try {
      res.set('Cache-Control', 'no-store');
      res.json({ data: await accountStore.stores(req.user) });
    } catch (error) { next(error); }
  });
  router.post('/', async (req, res, next) => {
    if (req.user.role !== 'Admin') return res.status(403).json({ error: 'FORBIDDEN', message: 'Chỉ Admin được tạo chi nhánh.' });
    try {
      const { name, address = '' } = req.body ?? {};
      if (typeof name !== 'string' || !name.trim() || name.trim().length > 150 || typeof address !== 'string' || address.trim().length > 255) {
        return res.status(400).json({ error: 'VALIDATION_ERROR', message: 'Nhập tên chi nhánh (tối đa 150 ký tự) và địa chỉ (tối đa 255 ký tự).' });
      }
      res.status(201).json({ id: await accountStore.createStore({ name: name.trim(), address: address.trim() }), message: 'Đã tạo chi nhánh.' });
    } catch (error) { next(error); }
  });
  return router;
}
