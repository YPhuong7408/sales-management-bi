import express from 'express';
import { purchaseRepository } from './repository.js';
import { integer, token, text, warehouseError } from '../warehouse/domain.js';

const bad = () => warehouseError('PURCHASE_VALIDATION');
function strictInteger(value, min = 1, max = 1000000) {
  if (!Number.isInteger(value)) throw bad();
  return integer(value, min, max);
}
function date(value, required = true) {
  if (value == null && !required) return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(`${value}T00:00:00Z`))) throw bad();
  return value;
}
function only(value, keys) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some(key => !keys.includes(key))) throw bad();
}
function lines(value) {
  if (!Array.isArray(value) || value.length < 1 || value.length > 50) throw bad();
  const seen = new Set();
  return value.map(row => {
    only(row, ['productId', 'quantity', 'cost', 'expiry', 'manufacturedAt']);
    const productId = strictInteger(row.productId), quantity = strictInteger(row.quantity);
    const cost = row.cost;
    if (typeof cost !== 'number' || !Number.isFinite(cost) || cost < 0 || cost > 9999999999999999.99) throw bad();
    const expiry = date(row.expiry), manufacturedAt = date(row.manufacturedAt, false);
    if (manufacturedAt && manufacturedAt > expiry) throw bad();
    if (seen.has(productId)) throw bad();
    seen.add(productId);
    return { productId, quantity, cost, expiry, manufacturedAt };
  });
}
export function createPurchaseRouter({ purchaseStore = purchaseRepository, store = purchaseStore } = {}) {
  const router = express.Router();
  const run = fn => async (req, res, next) => { res.set('Cache-Control', 'no-store'); try { await fn(req, res); } catch (error) { next(error); } };
  router.get('/ready', run(async (_req, res) => res.json({ ready: await store.ready() })));
  router.get('/options', run(async (req, res) => res.json(await store.options(req.user))));
  router.get('/', run(async (req, res) => res.json(await store.list(req.user))));
  router.get('/:id', run(async (req, res) => res.json({ data: await store.get(req.user, integer(req.params.id)) })));
  router.post('/', run(async (req, res) => {
    only(req.body, ['warehouseId', 'employeeId', 'key', 'items']);
    const data = { warehouseId: strictInteger(req.body.warehouseId), employeeId: req.body.employeeId == null ? null : strictInteger(req.body.employeeId), key: token(req.body.key), items: lines(req.body.items) };
    const result = await store.save(req.user, data);
    res.status(201).json({ data: result });
  }));
  router.post('/:id/confirm', run(async (req, res) => {
    only(req.body, ['version', 'key']);
    const version = text(req.body.version, 16, true), key = token(req.body.key);
    if (!/^[a-f0-9]{16}$/.test(version)) throw bad();
    res.json({ data: await store.confirm(req.user, integer(req.params.id), version, key) });
  }));
  router.post('/:id/cancel', run(async (req, res) => {
    only(req.body, ['version', 'key']);
    const version = text(req.body.version, 16, true), key = token(req.body.key);
    if (!/^[a-f0-9]{16}$/.test(version)) throw bad();
    res.json({ data: await store.confirm(req.user, integer(req.params.id), version, key, true) });
  }));
  router.use((error, _req, res, next) => {
    const map = {
      PURCHASE_VALIDATION: [400, 'Kiểm tra kho, sản phẩm, số lượng, giá vốn, ngày sản xuất và hạn dùng.'],
      PURCHASE_NOT_READY: [503, 'Quy trình nhập kho tổng chưa sẵn sàng trên database này.'],
      PURCHASE_TARGET: [503, 'Database hiện tại không nằm trong danh sách được phép.'],
      PURCHASE_FORBIDDEN: [403, 'Bạn chưa được phân quyền nhập hàng tại kho tổng.'],
      PURCHASE_APPROVAL_FORBIDDEN: [403, 'Chỉ quản lý kho tổng hoặc Admin được xác nhận phiếu nhập.'],
      PURCHASE_SELF_APPROVAL: [403, 'Người lập phiếu không được tự xác nhận phiếu đó.'],
      PURCHASE_EMPLOYEE: [400, 'Cần chọn nhân viên kho tổng đang hoạt động.'],
      PURCHASE_NOT_FOUND: [404, 'Không tìm thấy phiếu nhập trong phạm vi được cấp.'],
      WAREHOUSE_VALIDATION: [400, 'Thông tin phiếu nhập không hợp lệ.'],
      55101: [409, 'Kho tổng không hoạt động hoặc không hợp lệ.'], 55102: [403, 'Bạn chưa được phân quyền nhập tại kho tổng.'],
      55104: [400, 'Nhân viên lập phiếu không hoạt động hoặc không khớp tài khoản.'], 55105: [400, 'Kiểm tra sản phẩm, đơn vị, số lượng, giá và hạn sử dụng.'],
      55106: [409, 'Khóa tạo đã được dùng với nội dung khác.'], 55107: [409, 'Phiếu đã thay đổi hoặc kết thúc. Hãy tải lại.'],
      55108: [404, 'Không tìm thấy phiếu nhập.'], 55109: [409, 'Kho đang được cập nhật đồng thời. Hãy thử lại.'],
      1205: [409, 'Có cập nhật đồng thời. Hãy tải lại rồi thử lại.'], 2627: [409, 'Mã phiếu hoặc thao tác đã tồn tại.'],
    };
    const result = map[error.code] ?? map[error.number];
    if (!result) return next(error);
    res.status(result[0]).json({ error: error.code ?? `PURCHASE_SQL_${error.number}`, message: result[1] });
  });
  return router;
}
