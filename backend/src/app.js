import { stockHistory } from './warehouse/history.js';
import { selectAnalyticsView } from './config/db.js';
import {createReportRouter} from './reports/routes.js';
import {createStocktakeRouter} from './stocktake/routes.js';
import express from 'express';
import { checkDatabase } from './config/db.js';
import { createAuth } from './auth/routes.js';
import { createAccountsRouter, createStoresRouter } from './accounts/routes.js';
import { createProductsRouter } from './products/routes.js';
import { createCustomersRouter } from './customers/routes.js';
import { vouchers } from './vouchers/routes.js';
import { createSalesRouter } from './sales/routes.js';
import { createWarehouseRouter } from './warehouse/routes.js';
import { createTransferRouter } from './transfers/routes.js';
import { createEmployeeRouter } from './employees/routes.js';
import { createDashboardRouter } from './dashboard/routes.js';
import { createWorkflowRouter } from './transfers/workflow-routes.js';
import { createPurchaseRouter } from './purchases/routes.js';
import { createAlertsRouter } from './alerts/routes.js';
export function createApp(authOptions) {
const app = express();
const auth = createAuth(authOptions);

app.disable('x-powered-by');
app.use('/api/customers/import', auth.requireAuth, auth.protectWrite,
  (req,res,next) => req.user.role === 'Admin' ? next() : res.status(403).json({error:'FORBIDDEN'}),
  express.json({ limit: '3mb' }));
app.use('/api/transfers', auth.requireAuth, auth.protectWrite, express.json({ limit: '128kb' }));
app.use('/api/supply-workflow', auth.requireAuth, auth.protectWrite, express.json({ limit: '128kb' }));
app.use(express.json({ limit: '16kb' }));

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'sales-management-bi-api', stage: 'skeleton' });
});

app.get('/api/health/db', async (_req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    await checkDatabase();
    res.json({ status: 'ok', database: 'connected' });
  } catch (error) {
    const configMissing = error.code === 'DB_CONFIG_ERROR';
    console.error(configMissing ? 'Database configuration invalid.' : 'Database health check failed.');
    res.status(503).json({
      status: 'error',
      error: configMissing ? 'DB_CONFIG_ERROR' : 'DB_UNAVAILABLE',
      message: configMissing
        ? 'Kiểm tra cấu hình database trong backend/.env.'
        : 'Không thể kết nối hoặc truy vấn database. Kiểm tra SQL Server và cấu hình kết nối.',
    });
  }
});

app.use('/api/auth', auth.router);
app.use('/api', auth.requireAuth, auth.protectWrite, auth.authorizeModule);
app.use('/api/accounts', createAccountsRouter(authOptions));
app.use('/api/stores', createStoresRouter(authOptions));
app.use('/api', createProductsRouter(authOptions));
app.use('/api/customers', createCustomersRouter(authOptions));
app.use('/api/vouchers', vouchers);
app.use('/api/sales', createSalesRouter(authOptions));
app.use('/api/inventory/history', stockHistory);
app.use('/api', createWarehouseRouter(authOptions));
app.use('/api', createTransferRouter(authOptions));
app.use('/api/stock-adjustments', createStocktakeRouter(authOptions));
app.use('/api/employees', createEmployeeRouter(authOptions));
app.use('/api/reports', selectAnalyticsView, createReportRouter(authOptions));
app.use('/api/dashboard', selectAnalyticsView, createDashboardRouter(authOptions));
app.use('/api/supply-workflow', createWorkflowRouter(authOptions));
app.use('/api/purchases', createPurchaseRouter(authOptions));
app.use('/api/alerts', createAlertsRouter(authOptions));

// Các endpoint dưới đây chủ động chưa triển khai: chưa có DB và dữ liệu sản phẩm.
// HTTP 501 là chính xác hơn trả về dữ liệu giả hoặc 200 trống khi chưa kết nối SQL.
const pendingPaths = [
  '/api/products', '/api/categories', '/api/customers',
  '/api/employees', '/api/sales',
  '/api/inventory', '/api/stock-adjustments', '/api/reports',
];
for (const path of pendingPaths) {
  app.all([path, `${path}/*rest`], (req, res) => {
    res.status(501).json({
      error: 'NOT_IMPLEMENTED',
      message: 'Chức năng chưa triển khai. Database và API sẽ được kết nối ở bước tiếp theo.',
      path: req.path,
    });
  });
}

app.use((req, res) => res.status(404).json({ error: 'NOT_FOUND', path: req.path }));
app.use((error, _req, res, _next) => {
  if (error.type === 'entity.too.large') return res.status(413).json({ error: 'PAYLOAD_TOO_LARGE', message: 'Dữ liệu gửi lên vượt giới hạn cho phép.' });
  const invalid = error.type === 'entity.parse.failed' || error.type === 'entity.too.large';
  res.status(invalid ? 400 : 503).json({ error: invalid ? 'INVALID_JSON' : 'SERVICE_UNAVAILABLE',
    message: invalid ? 'Dữ liệu yêu cầu không hợp lệ.' : 'Dịch vụ chưa sẵn sàng. Vui lòng liên hệ quản trị viên kiểm tra database và cấu hình.' });
});
return app;


}
