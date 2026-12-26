USE [QuanLyBanHangBI_DW];
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
SET ANSI_WARNINGS ON;
SET ARITHABORT ON;
GO
SET XACT_ABORT ON;
BEGIN TRANSACTION;
GO
-- One completed line per row. Count distinct orders in the filter context.
CREATE OR ALTER VIEW pbi.vw_RevenueAnalysis AS
SELECT SalesKey, OrderId, DateKey, StoreKey, ProductKey, SalesChannel, OrderHourVN,
       Quantity, GrossAmount, DiscountAmount, NetRevenue
FROM pbi.FactSales WHERE OrderStatus='Completed';
GO
CREATE OR ALTER VIEW pbi.vw_ProfitAnalysis AS
SELECT SalesKey, OrderId, DateKey, StoreKey, ProductKey, SalesChannel,
       Quantity, UnitPrice, UnitCost, NetRevenue, COGS, GrossProfit
FROM pbi.FactSales WHERE OrderStatus='Completed';
GO
-- Destination warehouse. Internal transfers are not external purchases.
CREATE OR ALTER VIEW pbi.vw_SupplyAnalysis AS
SELECT 'INTAKE' AS FlowType, ReceiptId AS DocumentId, DateKey, WarehouseKey,
       CAST(NULL AS int) AS StoreKey, ProductKey, Quantity, TotalCost AS CostAmount
FROM pbi.FactCentralIntake
UNION ALL
SELECT 'TRANSFER', TransferId, DateKey, DestWarehouseKey, DestStoreKey,
       ProductKey, Quantity, TransferValue FROM pbi.FactBranchTransfer;
GO
CREATE OR ALTER VIEW pbi.vw_StockMovement AS
SELECT MovementId, DateKey, WarehouseKey, StoreKey, ProductKey, MovementType,
       QuantityDelta, CASE WHEN MovementType='SALE_OUT' THEN -QuantityDelta ELSE 0 END AS SoldQty,
       OccurredAtVN, DocumentCode
FROM pbi.FactInventoryMovement;
GO
CREATE OR ALTER VIEW pbi.vw_CurrentInventory AS
SELECT SnapshotDateKey, WarehouseKey, StoreKey, ProductKey, OnHandQty, ReservedQty,
       ShippingQty, AvailableQty, UsableQty, MinThreshold, MaxThreshold, IsConfigured,
       Expiring7DaysQty, ExpiredQty, AlertStatus
FROM pbi.FactInventorySnapshot
WHERE SnapshotDateKey=(SELECT MAX(SnapshotDateKey) FROM pbi.FactInventorySnapshot);
GO
CREATE OR ALTER VIEW pbi.vw_InventoryAlerts AS
SELECT i.*, CASE WHEN AlertStatus='Red' THEN 1 ELSE 0 END AS IsLow,
       CASE WHEN AvailableQty<=0 THEN 1 ELSE 0 END AS IsOut
FROM pbi.vw_CurrentInventory i
WHERE AlertStatus IN ('Red','Yellow') OR AvailableQty<=0 OR Expiring7DaysQty>0 OR ExpiredQty>0;
GO
CREATE OR ALTER VIEW pbi.vw_ProductConsumption AS
SELECT DateKey, StoreKey, ProductKey, SalesChannel, OrderHourVN,
       SUM(CONVERT(bigint,Quantity)) AS UnitsSold, SUM(NetRevenue) AS Revenue
FROM pbi.vw_RevenueAnalysis
GROUP BY DateKey, StoreKey, ProductKey, SalesChannel, OrderHourVN;
GO
-- One row per order. Event date for non-completed orders may be the creation date.
CREATE OR ALTER VIEW pbi.vw_OrderStatusAnalysis AS
SELECT OrderId, DateKey, StoreKey, SalesChannel, OrderStatus
FROM pbi.FactSales
GROUP BY OrderId, DateKey, StoreKey, SalesChannel, OrderStatus;
GO
COMMIT;
GO
