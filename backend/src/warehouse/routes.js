import express from 'express';
import { warehouseRepository } from './repository.js';
import { integer, text, warehouseError } from './domain.js';

export function createWarehouseRouter({ warehouseStore = warehouseRepository } = {}) {
  const router = express.Router();
  function endpoint(method, path, work) {
    router[method](path, async (req, res, next) => {
      try { await work(req, res); } catch (error) { next(error); }
    });
  }
  function pagination(query) {
    return { page: integer(query.page ?? 1, 1, 1000000), pageSize: integer(query.pageSize ?? 20, 1, 100) };
  }
  endpoint('get', '/warehouses', async (req, res) => res.json({ data: await warehouseStore.warehouses(req.user) }));
  endpoint('get', '/warehouses/permissions', async (req, res) => res.json(await warehouseStore.permissions(req.user)));
  endpoint('patch', '/warehouses/:id', async (req, res) => {
    await warehouseStore.updateWarehouse(req.user, integer(req.params.id), {
      name: text(req.body?.name, 150, true), address: text(req.body?.address ?? '', 255),
    });
    res.json({ success: true });
  });
  endpoint('post', '/warehouses/:id/permissions', async (req, res) => {
    if (!['Read', 'Transfer', 'Receive', 'Purchase'].includes(req.body?.action) || typeof req.body.enabled !== 'boolean') throw warehouseError();
    await warehouseStore.permission(req.user, integer(req.params.id), integer(req.body.accountId), req.body.action, req.body.enabled);
    res.json({ success: true });
  });
  endpoint('get', '/inventory', async (req, res) => {
    const alert = req.query.alert ?? '';
    if (!['', 'low', 'high', 'unconfigured', 'expiring', 'expired'].includes(alert)) throw warehouseError();
    res.json(await warehouseStore.inventory(req.user, { ...pagination(req.query), search: text(req.query.search ?? '', 160), alert,
      warehouseId: req.query.warehouseId ? integer(req.query.warehouseId) : null, categoryId: req.query.categoryId ? integer(req.query.categoryId) : null }));
  });
  endpoint('get', '/inventory/lots', async (req, res) => res.json({ data: await warehouseStore.lots(req.user, integer(req.query.warehouseId), integer(req.query.productId)) }));
  endpoint('get', '/inventory/movements', async (req, res) => {
    const kind = req.query.kind ?? '';
    if (!['', 'PURCHASE_IN', 'SALE_OUT', 'TRANSFER_IN', 'TRANSFER_OUT', 'ADJUST_IN', 'ADJUST_OUT'].includes(kind)) throw warehouseError();
    res.set('Cache-Control', 'no-store');
    res.json(await warehouseStore.movements(req.user, {
      warehouseId: integer(req.query.warehouseId), productId: integer(req.query.productId),
      lotId: req.query.lotId ? integer(req.query.lotId) : null, kind, ...pagination(req.query),
    }));
  });
  endpoint('patch', '/inventory/thresholds', async (req, res) => {
    const minimum = integer(req.body?.minimum, 0);
    const maximum = req.body?.maximum == null ? null : integer(req.body.maximum, minimum);
    await warehouseStore.threshold(req.user, integer(req.body.warehouseId), integer(req.body.productId), minimum, maximum);
    res.json({ success: true });
  });
  endpoint('patch', '/inventory/products/:id/unit', async (req, res) => {
    await warehouseStore.unit(req.user, integer(req.params.id), text(req.body?.unit, 30, true));
    res.json({ success: true });
  });
  router.use((error, _req, res, next) => {
    const errors = {
      WAREHOUSE_VALIDATION: [400, 'Thông tin kho, đơn vị, ngưỡng hoặc phân trang không hợp lệ.'],
      WAREHOUSE_TARGET: [503, 'Database chưa đúng đích của module kho.'],
      WAREHOUSE_NOT_READY: [503, 'Module kho đang chờ triển khai migration 013–014 đã kiểm thử.'],
      WAREHOUSE_TRANSFERS_NOT_READY: [503, 'Quyền giao/nhận hàng đang chờ triển khai migration 015–016.'],
      WAREHOUSE_FORBIDDEN: [403, 'Bạn chưa được cấp quyền thực hiện tại kho này.'],
      WAREHOUSE_NOT_FOUND: [404, 'Không tìm thấy dữ liệu trong phạm vi quyền của bạn.'],
    };
    const sqlErrors = {
      55101: [409, 'Kho tổng ngừng hoạt động hoặc chưa sẵn sàng.'], 55102: errors.WAREHOUSE_FORBIDDEN,
      55105: errors.WAREHOUSE_VALIDATION, 55106: [409, 'Khóa yêu cầu đã được sử dụng với nội dung khác.'],
      55107: [409, 'Phiếu đã thay đổi hoặc kết thúc. Hãy tải lại trước khi thao tác.'], 55108: errors.WAREHOUSE_NOT_FOUND,
      55109: [409, 'Kho đang được cập nhật đồng thời. Vui lòng thử lại.'],
      55110: [409, 'Sản phẩm đã có chứng từ. Cần đối soát trước khi thay đổi đơn vị.'],
      2601: [409, 'Mã đã tồn tại.'], 2627: [409, 'Mã hoặc khóa thao tác đã tồn tại.'], 1205: [409, 'Có cập nhật đồng thời. Hãy thử lại.'],
      8115: [400, 'Số lượng hoặc tổng tiền vượt giới hạn lưu trữ.'],
    };
    const mapped = errors[error.code] ?? sqlErrors[error.number];
    if (!mapped) return next(error);
    res.status(mapped[0]).json({ error: error.code ?? `WAREHOUSE_SQL_${error.number}`, message: mapped[1] });
  });
  return router;
}
