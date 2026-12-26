import './env.js';
import sql from 'mssql';
import { AsyncLocalStorage } from 'node:async_hooks';

const sourceContext = new AsyncLocalStorage();
const historySources = new Map([
  ['sales25', 'SalesBI_Simulation_25M'],
  ['history24', 'SalesBI_HistoryDemo_2026113002'],
  ['live', ''],
]);

// Mounted after authorization on the two read-only routers only.
export function selectAnalyticsView(req, res, next) {
  const match = req.url.match(/^\/view\/([^/?]+)(?=\/|\?|$)/);
  if (!match) return next();
  if (process.env.NODE_ENV === 'production' || req.method !== 'GET' ||
      !['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress) ||
      !historySources.has(match[1])) return res.sendStatus(404);
  req.url = req.url.slice(match[0].length);
  if (!req.url.startsWith('/')) req.url = '/' + req.url;
  res.set('Cache-Control','private, no-store');
  return sourceContext.run(historySources.get(match[1]), next);
}
function analyticsName() {
  return sourceContext.getStore() ?? process.env.BI_DATABASE_NAME?.trim();
}

let poolPromise;
const analyticsPools = new Map();
const ALLOWED_ANALYTICS_DATABASES = {
  SalesBI_HistoryDemo_2026113002: { mode: 'simulation', label: 'Bộ dữ liệu mô phỏng học thuật 24 tháng', from: '2024-12-01', to: '2026-11-30' },
  SalesBI_Simulation_25M: { mode: 'simulation', label: 'Bộ dữ liệu mô phỏng học thuật 25 tháng (SalesBI_Simulation_25M)', from: '2024-12-01', to: '2026-12-21' },
};

function configError() {
  return Object.assign(new Error('Invalid database configuration'), { code: 'DB_CONFIG_ERROR' });
}

function booleanSetting(name, fallback) {
  const value = process.env[name];
  if (value === undefined || value === '') return fallback;
  if (value !== 'true' && value !== 'false') throw configError();
  return value === 'true';
}

export function getDatabaseConfig() {
  for (const name of ['DB_SERVER', 'DB_NAME', 'DB_USER', 'DB_PASSWORD']) {
    if (!process.env[name]?.trim()) throw configError();
  }
  const port = Number(process.env.DB_PORT || 1433);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw configError();
  return {
    server: process.env.DB_SERVER.trim(),
    database: process.env.DB_NAME.trim(),
    user: process.env.DB_USER.trim(),
    password: process.env.DB_PASSWORD,
    port,
    connectionTimeout: 5000,
    requestTimeout: 5000,
    pool: { max: 5, min: 0, idleTimeoutMillis: 30000 },
    options: {
      encrypt: booleanSetting('DB_ENCRYPT', true),
      trustServerCertificate: booleanSetting('DB_TRUST_SERVER_CERTIFICATE', false),
    },
  };
}

export async function getPool() {
  if (!poolPromise) {
    const pool = new sql.ConnectionPool(getDatabaseConfig());
    // Never log raw driver errors: they may contain connection details.
    pool.on('error', () => console.error('SQL Server pool error.'));
    poolPromise = pool.connect().catch(async (error) => {
      await pool.close().catch(() => {});
      poolPromise = undefined;
      throw error;
    });
  }
  return poolPromise;
}

// BI can read the isolated academic history database while authentication and
// every operational write continue to use DB_NAME. Never accept an arbitrary
// database name here.
export const getAnalyticsPool = () => analyticsPool(analyticsName());
export const getStockHistoryPool = () => analyticsPool('SalesBI_HistoryDemo_2026113002');
export const getSalesHistoryPool = () => analyticsPool('SalesBI_Simulation_25M');

async function analyticsPool(selected) {
  if (!selected) return getPool();
  if (!ALLOWED_ANALYTICS_DATABASES[selected]) throw configError();
  if (!analyticsPools.has(selected)) {
    const config = { ...getDatabaseConfig(), database: selected, requestTimeout: 30000 };
    const pool = new sql.ConnectionPool(config);
    pool.on('error', () => console.error('Analytics SQL Server pool error.'));
    analyticsPools.set(selected, pool.connect().catch(async error => {
      await pool.close().catch(() => {});
      analyticsPools.delete(selected);
      throw error;
    }));
  }
  return analyticsPools.get(selected);
}

export function getAnalyticsSource() {
  const selected = analyticsName();
  return ALLOWED_ANALYTICS_DATABASES[selected]
    ?? { mode: 'operational', label: 'Dữ liệu vận hành hiện được kết nối' };
}

export async function checkDatabase() {
  const pool = await getPool();
  const result = await pool.request().query('SELECT 1 AS ok');
  if (result.recordset[0]?.ok !== 1) throw new Error('Database health check failed');
}

export async function closeDatabase() {
  const pending = poolPromise;
  poolPromise = undefined;
  if (pending) {
    const pool = await pending.catch(() => null);
    if (pool) await pool.close();
  }
  const pendingViews = [...analyticsPools.values()];
  analyticsPools.clear();
  for (const analyticsPending of pendingViews) {
    const pool = await analyticsPending.catch(() => null);
    if (pool) await pool.close();
  }
}
