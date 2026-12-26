/* ============================================================================
   03_Create_PowerBI_Views.sql
   Lớp Semantic Views trong schema [pbi] dành cho Power BI Desktop
   ============================================================================ */

USE [QuanLyBanHangBI_DW];
GO

CREATE OR ALTER VIEW pbi.DimDate AS SELECT * FROM dw.DimDate;
GO
CREATE OR ALTER VIEW pbi.DimStore AS SELECT StoreKey, StoreId, StoreCode, StoreName, Address, IsActive FROM dw.DimStore;
GO
CREATE OR ALTER VIEW pbi.DimWarehouse AS SELECT WarehouseKey, WarehouseId, WarehouseCode, WarehouseName, WarehouseType, StoreId, Address, IsActive FROM dw.DimWarehouse;
GO
CREATE OR ALTER VIEW pbi.DimProduct AS SELECT ProductKey, ProductId, Sku, ProductName, CategoryId, CategoryName, MainGroup, Brand, Unit, Capacity, Pack, CurrentSalePrice, ReorderLevel, IsActive FROM dw.DimProduct;
GO
CREATE OR ALTER VIEW pbi.DimCustomer AS SELECT CustomerKey, CustomerId, CustomerCode, CustomerName, IsAnonymous, CreatedAtUTC FROM dw.DimCustomer;
GO
CREATE OR ALTER VIEW pbi.DimEmployee AS SELECT EmployeeKey, EmployeeId, EmployeeCode, EmployeeName, StoreId, RoleCode, RoleName, WorkLocation, IsActive FROM dw.DimEmployee;
GO
CREATE OR ALTER VIEW pbi.FactSales AS SELECT SalesKey, OrderDetailId, OrderId, OrderCode, OrderStatus, SalesChannel, PaymentMethod, DateKey, OrderHourVN, ProductKey, StoreKey, CustomerKey, EmployeeKey, Quantity, UnitPrice, UnitCost, GrossAmount, DiscountAmount, NetRevenue, COGS, GrossProfit, CompletedAtVN FROM dw.FactSales;
GO
CREATE OR ALTER VIEW pbi.FactCentralIntake AS SELECT IntakeKey, ReceiptDetailId, ReceiptId, ReceiptCode, DateKey, ProductKey, WarehouseKey, EmployeeKey, Quantity, UnitCost, TotalCost, UnitSnapshot, ExpiryDate, ConfirmedAtVN FROM dw.FactCentralIntake;
GO
CREATE OR ALTER VIEW pbi.FactBranchTransfer AS SELECT TransferKey, TransferId, LotId, TransferCode, LotCode, DateKey, ProductKey, SourceWarehouseKey, DestWarehouseKey, DestStoreKey, EmployeeKey, Quantity, UnitCost, TransferValue, ReceivedAtVN FROM dw.FactBranchTransfer;
GO
CREATE OR ALTER VIEW pbi.FactInventorySnapshot AS SELECT SnapshotKey, SnapshotDateKey, WarehouseKey, StoreKey, ProductKey, OnHandQty, ReservedQty, ShippingQty, AvailableQty, UsableQty, MinThreshold, MaxThreshold, IsConfigured, Expiring7DaysQty, ExpiredQty, AlertStatus FROM dw.FactInventorySnapshot;
GO
CREATE OR ALTER VIEW pbi.FactInventoryMovement AS SELECT MovementKey, MovementId, DateKey, WarehouseKey, StoreKey, ProductKey, EmployeeKey, MovementType, QuantityDelta, LotBalanceAfter, DocumentCode, OccurredAtVN FROM dw.FactInventoryMovement;
GO
CREATE OR ALTER VIEW pbi.EtlBatchLog AS SELECT * FROM etl.BatchLog;
GO
