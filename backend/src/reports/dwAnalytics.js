import sql from 'mssql';
import { getDatabaseConfig } from '../config/db.js';

let dwPoolPromise;

async function getDwPool() {
  if (!dwPoolPromise) {
    const cfg = { ...getDatabaseConfig(), database: 'QuanLyBanHangBI_DW', requestTimeout: 30000 };
    const pool = new sql.ConnectionPool(cfg);
    pool.on('error', () => console.error('Data Warehouse SQL pool error.'));
    dwPoolPromise = pool.connect().catch(async (err) => {
      await pool.close().catch(() => {});
      dwPoolPromise = undefined;
      throw err;
    });
  }
  return dwPoolPromise;
}

export async function closeDwPool() {
  const pending = dwPoolPromise;
  dwPoolPromise = undefined;
  if (pending) {
    const pool = await pending.catch(() => null);
    if (pool) await pool.close();
  }
}

export function validateDwScope(user, query = {}) {
  const role = user?.role;
  if (!['Admin', 'StoreManager', 'WarehouseManager'].includes(role)) {
    throw Object.assign(new Error('Forbidden'), { code: 'REPORT_FORBIDDEN' });
  }
  if (role === 'StoreManager' && user.location === 'Central') {
    throw Object.assign(new Error('Forbidden'), { code: 'REPORT_FORBIDDEN' });
  }
  const rawYear = query.year ? String(query.year).trim() : '';
  const year = rawYear === '' ? null : Number(rawYear);
  if (year !== null && (!Number.isInteger(year) || year < 2020 || year > 2035)) {
    throw Object.assign(new Error('Invalid year'), { code: 'REPORT_FILTER' });
  }
  let storeId = null;
  if (role === 'StoreManager') {
    if (!Number.isSafeInteger(user.storeId) || user.storeId < 1) {
      throw Object.assign(new Error('Forbidden'), { code: 'REPORT_FORBIDDEN' });
    }
    storeId = user.storeId;
  } else if (role === 'Admin' && query.storeId) {
    const parsed = Number(query.storeId);
    if (!Number.isInteger(parsed) || parsed < 1) {
      throw Object.assign(new Error('Invalid storeId'), { code: 'REPORT_FILTER' });
    }
    storeId = parsed;
  }
  return { role, isCentral: role === 'WarehouseManager', year, storeId };
}

export async function readDwAnalytics(user, query = {}, poolProvider = getDwPool) {
  const scope = validateDwScope(user, query);
  const pool = await poolProvider();
  const req = pool
    .request()
    .input('year', sql.SmallInt, scope.year)
    .input('storeId', sql.Int, scope.storeId)
    .input('isCentral', sql.Bit, scope.isCentral);

  const rs = (
    await req.query(`
SET NOCOUNT ON;

DECLARE @minKey INT = CASE WHEN @year IS NULL THEN 19000101 ELSE @year * 10000 + 101 END;
DECLARE @maxKey INT = CASE WHEN @year IS NULL THEN 29991231 ELSE @year * 10000 + 1231 END;
DECLARE @storeKey INT = (SELECT StoreKey FROM dw.DimStore WHERE StoreId = @storeId);
DECLARE @maxSnap INT = (SELECT MAX(SnapshotDateKey) FROM dw.FactInventorySnapshot);

-- Pre-aggregate once per OrderId so zero COUNT(DISTINCT) spools are needed (low memory grant, fast).
SELECT
  f.OrderId,
  MAX(f.OrderStatus) AS OrderStatus,
  MAX(f.SalesChannel) AS SalesChannel,
  MAX(f.PaymentMethod) AS PaymentMethod,
  MAX(f.OrderHourVN) AS OrderHourVN,
  MAX(f.DateKey / 100) AS PeriodInt,
  MAX(f.StoreKey) AS StoreKey,
  MAX(f.CustomerKey) AS CustomerKey,
  MAX(f.EmployeeKey) AS EmployeeKey,
  SUM(CONVERT(BIGINT, f.Quantity)) AS Qty,
  SUM(f.DiscountAmount) AS Disc,
  SUM(f.NetRevenue) AS Rev,
  SUM(COALESCE(f.COGS, 0)) AS Cogs,
  SUM(COALESCE(f.GrossProfit, 0)) AS Profit
INTO #Ord
FROM dw.FactSales f
WHERE @isCentral = 0
  AND f.DateKey BETWEEN @minKey AND @maxKey
  AND (@storeKey IS NULL OR f.StoreKey = @storeKey)
GROUP BY f.OrderId
OPTION (MAXDOP 1, RECOMPILE, MAX_GRANT_PERCENT=2);

-- Materialize latest daily inventory snapshot ONCE
SELECT
  i.WarehouseKey, i.StoreKey, i.ProductKey,
  i.OnHandQty, i.AvailableQty, i.MinThreshold,
  i.Expiring7DaysQty, i.ExpiredQty, i.AlertStatus
INTO #Inv
FROM dw.FactInventorySnapshot i
JOIN dw.DimWarehouse w ON w.WarehouseKey = i.WarehouseKey
WHERE i.SnapshotDateKey = @maxSnap
  AND ((@isCentral = 1 AND w.WarehouseType = 'Central')
       OR (@isCentral = 0 AND (@storeKey IS NULL OR i.StoreKey = @storeKey)))
OPTION (MAXDOP 1, RECOMPILE, MAX_GRANT_PERCENT=2);

-- 1. Latest successful SSIS ETL batch log
SELECT TOP 1
  BatchId, SourceDatabase, Status, StartedAtUTC, CompletedAtUTC,
  DimRowsLoaded, FactSalesRows, FactIntakeRows, FactTransferRows, FactMovementRows, FactSnapshotRows,
  OltpCompletedOrders, DwCompletedOrders,
  CONVERT(VARCHAR(40), OltpRevenue) AS OltpRevenue,
  CONVERT(VARCHAR(40), DwRevenue) AS DwRevenue,
  ReconciliationPassed
FROM etl.BatchLog
WHERE Status = 'Success'
ORDER BY BatchId DESC;

-- 2. Available years & stores
SELECT DISTINCT YearNumber AS year FROM dw.DimDate d
WHERE EXISTS (SELECT 1 FROM dw.FactSales f WHERE f.DateKey BETWEEN d.YearNumber * 10000 + 101 AND d.YearNumber * 10000 + 1231)
ORDER BY YearNumber;

SELECT StoreId AS id, StoreCode AS code, StoreName AS name
FROM dw.DimStore
WHERE @isCentral = 0 AND (@storeId IS NULL OR StoreId = @storeId)
ORDER BY StoreCode;

-- 3. Sales KPIs (zero DISTINCT!)
SELECT
  CONVERT(VARCHAR(40), COALESCE(SUM(CASE WHEN OrderStatus = 'Completed' THEN Rev ELSE 0 END), 0)) AS netRevenue,
  CONVERT(VARCHAR(40), COALESCE(SUM(CASE WHEN OrderStatus = 'Completed' THEN Cogs ELSE 0 END), 0)) AS cogs,
  CONVERT(VARCHAR(40), COALESCE(SUM(CASE WHEN OrderStatus = 'Completed' THEN Profit ELSE 0 END), 0)) AS grossProfit,
  CONVERT(VARCHAR(40), COALESCE(SUM(CASE WHEN OrderStatus = 'Completed' THEN Disc ELSE 0 END), 0)) AS discountAmount,
  COALESCE(SUM(CASE WHEN OrderStatus = 'Completed' THEN Qty ELSE 0 END), 0) AS unitsSold,
  SUM(CASE WHEN OrderStatus = 'Completed' THEN 1 ELSE 0 END) AS completedOrders,
  COUNT(*) AS totalOrders,
  SUM(CASE WHEN OrderStatus = 'Cancelled' THEN 1 ELSE 0 END) AS cancelledOrders,
  SUM(CASE WHEN OrderStatus = 'Returned' THEN 1 ELSE 0 END) AS returnedOrders
FROM #Ord;

-- 4. Supply & Inventory KPIs
SELECT
  CONVERT(VARCHAR(40), COALESCE(SUM(TotalCost), 0)) AS intakeValue,
  COALESCE(SUM(CONVERT(BIGINT, Quantity)), 0) AS intakeUnits,
  COUNT(DISTINCT ReceiptId) AS intakeDocs
FROM dw.FactCentralIntake
WHERE DateKey BETWEEN @minKey AND @maxKey
  AND (@storeKey IS NULL OR @isCentral = 1)
OPTION (MAXDOP 1);

SELECT
  CONVERT(VARCHAR(40), COALESCE(SUM(TransferValue), 0)) AS transferValue,
  COALESCE(SUM(CONVERT(BIGINT, Quantity)), 0) AS transferUnits,
  COUNT(DISTINCT TransferId) AS transferDocs
FROM dw.FactBranchTransfer
WHERE DateKey BETWEEN @minKey AND @maxKey
  AND (@storeKey IS NULL OR DestStoreKey = @storeKey)
OPTION (MAXDOP 1);

SELECT
  COALESCE(SUM(OnHandQty), 0) AS onHandQty,
  COALESCE(SUM(AvailableQty), 0) AS availableQty,
  COALESCE(SUM(CASE WHEN AlertStatus = 'Red' THEN 1 ELSE 0 END), 0) AS redAlerts,
  COALESCE(SUM(CASE WHEN AlertStatus = 'Yellow' THEN 1 ELSE 0 END), 0) AS yellowAlerts,
  COALESCE(SUM(Expiring7DaysQty), 0) AS expiring7DaysQty,
  COALESCE(SUM(ExpiredQty), 0) AS expiredQty
FROM #Inv;

-- 5. Monthly Trend
WITH salesM AS (
  SELECT PeriodInt, COUNT(*) AS orders, SUM(Rev) AS revenue, SUM(Profit) AS profit, SUM(Qty) AS sold
  FROM #Ord WHERE OrderStatus = 'Completed' GROUP BY PeriodInt
), intakeM AS (
  SELECT DateKey / 100 AS PeriodInt, SUM(CONVERT(BIGINT, Quantity)) AS intake
  FROM dw.FactCentralIntake
  WHERE DateKey BETWEEN @minKey AND @maxKey AND (@storeKey IS NULL OR @isCentral = 1)
  GROUP BY DateKey / 100
), transferM AS (
  SELECT DateKey / 100 AS PeriodInt, SUM(CONVERT(BIGINT, Quantity)) AS transferred
  FROM dw.FactBranchTransfer
  WHERE DateKey BETWEEN @minKey AND @maxKey AND (@storeKey IS NULL OR DestStoreKey = @storeKey)
  GROUP BY DateKey / 100
), periods AS (
  SELECT PeriodInt FROM salesM UNION SELECT PeriodInt FROM intakeM UNION SELECT PeriodInt FROM transferM
)
SELECT
  CONCAT(p.PeriodInt / 100, '-', RIGHT('0' + CAST(p.PeriodInt % 100 AS VARCHAR(2)), 2)) AS period,
  COALESCE(s.orders, 0) AS orders,
  CONVERT(VARCHAR(40), COALESCE(s.revenue, 0)) AS revenue,
  CONVERT(VARCHAR(40), COALESCE(s.profit, 0)) AS profit,
  COALESCE(s.sold, 0) AS sold,
  COALESCE(i.intake, 0) AS intake,
  COALESCE(t.transferred, 0) AS transferred
FROM periods p
LEFT JOIN salesM s ON s.PeriodInt = p.PeriodInt
LEFT JOIN intakeM i ON i.PeriodInt = p.PeriodInt
LEFT JOIN transferM t ON t.PeriodInt = p.PeriodInt
ORDER BY p.PeriodInt
OPTION (MAXDOP 1);

-- 6. By Branch
SELECT
  s.StoreId AS id, s.StoreCode AS code, s.StoreName AS name,
  COUNT(*) AS orders,
  CONVERT(VARCHAR(40), COALESCE(SUM(o.Rev), 0)) AS revenue,
  CONVERT(VARCHAR(40), COALESCE(SUM(o.Profit), 0)) AS profit
FROM #Ord o JOIN dw.DimStore s ON s.StoreKey = o.StoreKey
WHERE o.OrderStatus = 'Completed'
GROUP BY s.StoreId, s.StoreCode, s.StoreName
ORDER BY SUM(o.Rev) DESC;

-- 7. By MainGroup Category & 8. Top 8 Products (single scan of FactSales by ProductKey)
SELECT
  f.ProductKey,
  SUM(CONVERT(BIGINT, f.Quantity)) AS qty,
  SUM(f.NetRevenue) AS rev,
  SUM(COALESCE(f.GrossProfit, 0)) AS prof
INTO #ProdAgg
FROM dw.FactSales f
WHERE @isCentral = 0 AND f.OrderStatus = 'Completed'
  AND f.DateKey BETWEEN @minKey AND @maxKey
  AND (@storeKey IS NULL OR f.StoreKey = @storeKey)
GROUP BY f.ProductKey
OPTION (MAXDOP 1, RECOMPILE, MAX_GRANT_PERCENT=2);

SELECT TOP 8
  p.MainGroup AS name,
  SUM(a.qty) AS quantity,
  CONVERT(VARCHAR(40), SUM(a.rev)) AS revenue,
  CONVERT(VARCHAR(40), SUM(a.prof)) AS profit
FROM #ProdAgg a JOIN dw.DimProduct p ON p.ProductKey = a.ProductKey
GROUP BY p.MainGroup
ORDER BY SUM(a.rev) DESC;

SELECT TOP 8
  p.Sku AS sku, p.ProductName AS name, p.Unit AS unit,
  a.qty AS quantity,
  CONVERT(VARCHAR(40), a.rev) AS revenue,
  CONVERT(VARCHAR(40), a.prof) AS profit
FROM #ProdAgg a JOIN dw.DimProduct p ON p.ProductKey = a.ProductKey
ORDER BY a.rev DESC;

-- 9. Peak Hours
SELECT OrderHourVN AS hour, COUNT(*) AS orders, CONVERT(VARCHAR(40), SUM(Rev)) AS revenue
FROM #Ord WHERE OrderStatus = 'Completed'
GROUP BY OrderHourVN ORDER BY OrderHourVN;

-- 10. Channel, Payment, Customer Split
SELECT SalesChannel AS name, COUNT(*) AS orders, CONVERT(VARCHAR(40), SUM(Rev)) AS revenue
FROM #Ord WHERE OrderStatus = 'Completed'
GROUP BY SalesChannel ORDER BY SUM(Rev) DESC;

SELECT PaymentMethod AS name, COUNT(*) AS orders, CONVERT(VARCHAR(40), SUM(Rev)) AS revenue
FROM #Ord WHERE OrderStatus = 'Completed'
GROUP BY PaymentMethod ORDER BY SUM(Rev) DESC;

SELECT
  CASE WHEN c.IsAnonymous = 1 THEN N'Khách lẻ (vãng lai)' ELSE N'Khách thành viên' END AS name,
  c.IsAnonymous AS isAnonymous,
  COUNT(*) AS orders,
  CONVERT(VARCHAR(40), SUM(o.Rev)) AS revenue
FROM #Ord o JOIN dw.DimCustomer c ON c.CustomerKey = o.CustomerKey
WHERE o.OrderStatus = 'Completed'
GROUP BY c.IsAnonymous ORDER BY c.IsAnonymous;

-- 11. Top Employees
SELECT TOP 10
  e.EmployeeName AS name, s.StoreName AS branch,
  COUNT(*) AS orders,
  CONVERT(VARCHAR(40), SUM(o.Rev)) AS revenue,
  CONVERT(VARCHAR(40), SUM(o.Profit)) AS profit
FROM #Ord o
JOIN dw.DimEmployee e ON e.EmployeeKey = o.EmployeeKey
JOIN dw.DimStore s ON s.StoreKey = o.StoreKey
WHERE o.OrderStatus = 'Completed'
GROUP BY e.EmployeeName, s.StoreName
ORDER BY SUM(o.Rev) DESC;

-- 12. Inventory Alerts
SELECT TOP 15
  w.WarehouseName AS warehouse, p.Sku AS sku, p.ProductName AS name, p.Unit AS unit,
  a.OnHandQty AS onHand, a.AvailableQty AS available, a.MinThreshold AS minimum,
  a.Expiring7DaysQty AS expiring, a.ExpiredQty AS expired, a.AlertStatus AS alertStatus
FROM #Inv a
JOIN dw.DimWarehouse w ON w.WarehouseKey = a.WarehouseKey
JOIN dw.DimProduct p ON p.ProductKey = a.ProductKey
WHERE a.AlertStatus IN ('Red', 'Yellow') OR a.AvailableQty <= 0 OR a.Expiring7DaysQty > 0 OR a.ExpiredQty > 0
ORDER BY CASE WHEN a.AlertStatus = 'Red' THEN 0 ELSE 1 END, a.AvailableQty;

DROP TABLE #Ord;
DROP TABLE #ProdAgg;
DROP TABLE #Inv;
`)
  ).recordsets;

  const sales = rs[3][0] || {};
  const intake = rs[4][0] || {};
  const transfer = rs[5][0] || {};
  const inv = rs[6][0] || {};
  const netRevNum = Number(sales.netRevenue || 0);
  const profitNum = Number(sales.grossProfit || 0);
  const completed = Number(sales.completedOrders || 0);
  const totalOrd = Number(sales.totalOrders || 0);

  return {
    database: 'QuanLyBanHangBI_DW',
    pbipPath: 'bi/PowerBI_StarSchema/QuanLyBanHangBI.pbip',
    scope,
    etlBatch: rs[0][0] || null,
    options: {
      years: rs[1].map((r) => r.year),
      stores: rs[2],
    },
    kpis: {
      netRevenue: sales.netRevenue || '0.00',
      cogs: sales.cogs || '0.00',
      grossProfit: sales.grossProfit || '0.00',
      grossMarginPct: netRevNum > 0 ? Number(((profitNum / netRevNum) * 100).toFixed(2)) : 0,
      discountAmount: sales.discountAmount || '0.00',
      unitsSold: Number(sales.unitsSold || 0),
      completedOrders: completed,
      totalOrders: totalOrd,
      cancelledOrders: Number(sales.cancelledOrders || 0),
      returnedOrders: Number(sales.returnedOrders || 0),
      cancelRatePct: totalOrd > 0 ? Number(((Number(sales.cancelledOrders || 0) / totalOrd) * 100).toFixed(2)) : 0,
      aov: completed > 0 ? Number((netRevNum / completed).toFixed(0)) : 0,
      intakeValue: intake.intakeValue || '0.00',
      intakeUnits: Number(intake.intakeUnits || 0),
      intakeDocs: Number(intake.intakeDocs || 0),
      transferValue: transfer.transferValue || '0.00',
      transferUnits: Number(transfer.transferUnits || 0),
      transferDocs: Number(transfer.transferDocs || 0),
      onHandQty: Number(inv.onHandQty || 0),
      availableQty: Number(inv.availableQty || 0),
      redAlerts: Number(inv.redAlerts || 0),
      yellowAlerts: Number(inv.yellowAlerts || 0),
      expiring7DaysQty: Number(inv.expiring7DaysQty || 0),
      expiredQty: Number(inv.expiredQty || 0),
    },
    monthly: rs[7],
    branches: rs[8],
    categories: rs[9],
    topProducts: rs[10],
    byHour: rs[11],
    byChannel: rs[12],
    byPayment: rs[13],
    customerSplit: rs[14],
    employees: rs[15],
    inventoryAlerts: rs[16],
  };
}
