import express from 'express';
import { dashboardFilters } from './domain.js';
import { dashboardRepository } from './repository.js';
export function createDashboardRouter({ dashboardStore = dashboardRepository } = {}) {
  const router = express.Router();
  router.get('/', async (req,res,next) => {
    res.set('Cache-Control','no-store');
    try { res.json(await dashboardStore.read(req.user, dashboardFilters(req.query, req.user))); }
    catch(error) {
      const status = error.code === 'DASHBOARD_FILTER' ? 400 : error.code === 'DASHBOARD_FORBIDDEN' || error.number === 55501 ? 403 : null;
      if (status) return res.status(status).json({ error: error.code ?? 'DASHBOARD_FORBIDDEN', message: status === 400 ? 'Chọn ngày hợp lệ cách nhau tối đa 765 ngày và nhóm biểu đồ theo ngày/tháng.' : 'Chi nhánh nằm ngoài phạm vi được giao.' });
      next(error);
    }
  });
  return router;
}
