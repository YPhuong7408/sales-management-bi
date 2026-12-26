/* ============================================================================
   01_Create_QuanLyBanHangBI_DW.sql
   Data Warehouse Star Schema cho Hệ thống Quản lý Bán hàng tích hợp BI
   (Mô hình chuỗi cửa hàng mô phỏng — Kho tổng công ty mẹ, không DimSupplier)
   ============================================================================ */

SET NOCOUNT ON;
GO

IF DB_ID(N'QuanLyBanHangBI_DW') IS NULL
BEGIN
    CREATE DATABASE [QuanLyBanHangBI_DW];
END;
GO

USE [QuanLyBanHangBI_DW];
GO

IF SCHEMA_ID(N'dw') IS NULL EXEC(N'CREATE SCHEMA [dw]');
IF SCHEMA_ID(N'etl') IS NULL EXEC(N'CREATE SCHEMA [etl]');
IF SCHEMA_ID(N'pbi') IS NULL EXEC(N'CREATE SCHEMA [pbi]');
GO

/* ============================================================================
   1. DIMENSIONS (Star Schema)
   ============================================================================ */

IF OBJECT_ID(N'dw.DimDate', N'U') IS NULL
BEGIN
    CREATE TABLE dw.DimDate (
        DateKey        INT          NOT NULL CONSTRAINT PK_DimDate PRIMARY KEY, -- YYYYMMDD
        FullDate       DATE         NOT NULL CONSTRAINT UQ_DimDate_FullDate UNIQUE,
        DayOfMonth     TINYINT      NOT NULL,
        DayOfWeek      TINYINT      NOT NULL, -- 1=CN..7=T7 (DATEFIRST 7)
        DayNameVi      NVARCHAR(20) NOT NULL,
        IsWeekend      BIT          NOT NULL,
        WeekOfYear     TINYINT      NOT NULL,
        MonthNumber    TINYINT      NOT NULL,
        MonthNameVi    NVARCHAR(20) NOT NULL,
        YearMonth      CHAR(7)      NOT NULL, -- YYYY-MM
        QuarterNumber  TINYINT      NOT NULL,
        YearQuarter    CHAR(7)      NOT NULL, -- YYYY-Q#
        YearNumber     SMALLINT     NOT NULL
    );
END;
GO

-- Populate DimDate: 2024-01-01 -> 2028-12-31 (idempotent)
SET DATEFIRST 7;
DECLARE @d DATE = '2024-01-01';
WHILE @d <= '2028-12-31'
BEGIN
    DECLARE @key INT = YEAR(@d) * 10000 + MONTH(@d) * 100 + DAY(@d);
    IF NOT EXISTS (SELECT 1 FROM dw.DimDate WHERE DateKey = @key)
    BEGIN
        INSERT dw.DimDate (
            DateKey, FullDate, DayOfMonth, DayOfWeek, DayNameVi, IsWeekend,
            WeekOfYear, MonthNumber, MonthNameVi, YearMonth, QuarterNumber, YearQuarter, YearNumber
        )
        VALUES (
            @key,
            @d,
            DAY(@d),
            DATEPART(WEEKDAY, @d),
            CASE DATEPART(WEEKDAY, @d)
                WHEN 1 THEN N'Chủ nhật' WHEN 2 THEN N'Thứ hai' WHEN 3 THEN N'Thứ ba'
                WHEN 4 THEN N'Thứ tư' WHEN 5 THEN N'Thứ năm' WHEN 6 THEN N'Thứ sáu'
                ELSE N'Thứ bảy' END,
            CASE WHEN DATEPART(WEEKDAY, @d) IN (1, 7) THEN 1 ELSE 0 END,
            DATEPART(ISO_WEEK, @d),
            MONTH(@d),
            CONCAT(N'Tháng ', MONTH(@d)),
            CONVERT(CHAR(7), @d, 126),
            DATEPART(QUARTER, @d),
            CONCAT(YEAR(@d), '-Q', DATEPART(QUARTER, @d)),
            YEAR(@d)
        );
    END;
    SET @d = DATEADD(DAY, 1, @d);
END;
GO

IF OBJECT_ID(N'dw.DimStore', N'U') IS NULL
BEGIN
    CREATE TABLE dw.DimStore (
        StoreKey     INT            IDENTITY(1,1) NOT NULL CONSTRAINT PK_DimStore PRIMARY KEY,
        StoreId      INT            NOT NULL CONSTRAINT UQ_DimStore_StoreId UNIQUE,
        StoreCode    VARCHAR(20)    NOT NULL,
        StoreName    NVARCHAR(150)  NOT NULL,
        Address      NVARCHAR(255)  NULL,
        IsActive     BIT            NOT NULL,
        LoadedAtUTC  DATETIME2(0)   NOT NULL CONSTRAINT DF_DimStore_LoadedAt DEFAULT SYSUTCDATETIME()
    );
END;
GO

IF OBJECT_ID(N'dw.DimWarehouse', N'U') IS NULL
BEGIN
    CREATE TABLE dw.DimWarehouse (
        WarehouseKey   INT            IDENTITY(1,1) NOT NULL CONSTRAINT PK_DimWarehouse PRIMARY KEY,
        WarehouseId    INT            NOT NULL CONSTRAINT UQ_DimWarehouse_WarehouseId UNIQUE,
        WarehouseCode  VARCHAR(20)    NOT NULL,
        WarehouseName  NVARCHAR(150)  NOT NULL,
        WarehouseType  VARCHAR(10)    NOT NULL, -- Central / Branch
        StoreId        INT            NULL,
        Address        NVARCHAR(255)  NULL,
        IsActive       BIT            NOT NULL,
        LoadedAtUTC    DATETIME2(0)   NOT NULL CONSTRAINT DF_DimWarehouse_LoadedAt DEFAULT SYSUTCDATETIME()
    );
END;
GO

IF OBJECT_ID(N'dw.DimProduct', N'U') IS NULL
BEGIN
    CREATE TABLE dw.DimProduct (
        ProductKey        INT            IDENTITY(1,1) NOT NULL CONSTRAINT PK_DimProduct PRIMARY KEY,
        ProductId         INT            NOT NULL CONSTRAINT UQ_DimProduct_ProductId UNIQUE,
        Sku               VARCHAR(40)    NOT NULL,
        ProductName       NVARCHAR(200)  NOT NULL,
        CategoryId        INT            NOT NULL,
        CategoryName      NVARCHAR(100)  NOT NULL,
        MainGroup         NVARCHAR(100)  NOT NULL,
        Brand             NVARCHAR(100)  NULL,
        Unit              NVARCHAR(30)   NULL,
        Capacity          NVARCHAR(100)  NULL,
        Pack              NVARCHAR(150)  NULL,
        CurrentSalePrice  DECIMAL(18,2)  NULL,
        ReorderLevel      INT            NOT NULL,
        IsActive          BIT            NOT NULL,
        LoadedAtUTC       DATETIME2(0)   NOT NULL CONSTRAINT DF_DimProduct_LoadedAt DEFAULT SYSUTCDATETIME()
    );
END;
GO

IF OBJECT_ID(N'dw.DimCustomer', N'U') IS NULL
BEGIN
    CREATE TABLE dw.DimCustomer (
        CustomerKey   INT            IDENTITY(1,1) NOT NULL CONSTRAINT PK_DimCustomer PRIMARY KEY,
        CustomerId    INT            NULL,
        CustomerCode  VARCHAR(30)    NOT NULL CONSTRAINT UQ_DimCustomer_Code UNIQUE,
        CustomerName  NVARCHAR(120)  NOT NULL,
        Phone         VARCHAR(40)    NULL,
        Email         VARCHAR(120)   NULL,
        Address       NVARCHAR(255)  NULL,
        IsAnonymous   BIT            NOT NULL CONSTRAINT DF_DimCustomer_Anon DEFAULT 0,
        CreatedAtUTC  DATETIME2(0)   NULL,
        LoadedAtUTC   DATETIME2(0)   NOT NULL CONSTRAINT DF_DimCustomer_LoadedAt DEFAULT SYSUTCDATETIME()
    );
    CREATE UNIQUE INDEX IX_DimCustomer_CustomerId ON dw.DimCustomer(CustomerId) WHERE CustomerId IS NOT NULL;
END;
GO

-- Ensure Anonymous walk-in customer surrogate row exists (CustomerKey = 0)
IF NOT EXISTS (SELECT 1 FROM dw.DimCustomer WHERE CustomerCode = 'KHACH_LE')
BEGIN
    SET IDENTITY_INSERT dw.DimCustomer ON;
    INSERT dw.DimCustomer (CustomerKey, CustomerId, CustomerCode, CustomerName, IsAnonymous)
    VALUES (0, NULL, 'KHACH_LE', N'Khách lẻ (không hồ sơ)', 1);
    SET IDENTITY_INSERT dw.DimCustomer OFF;
END;
GO

IF OBJECT_ID(N'dw.DimEmployee', N'U') IS NULL
BEGIN
    CREATE TABLE dw.DimEmployee (
        EmployeeKey   INT            IDENTITY(1,1) NOT NULL CONSTRAINT PK_DimEmployee PRIMARY KEY,
        EmployeeId    INT            NOT NULL CONSTRAINT UQ_DimEmployee_EmployeeId UNIQUE,
        EmployeeCode  VARCHAR(20)    NOT NULL,
        EmployeeName  NVARCHAR(120)  NOT NULL,
        StoreId       INT            NULL,
        RoleCode      VARCHAR(30)    NULL,
        RoleName      NVARCHAR(100)  NULL,
        WorkLocation  VARCHAR(20)    NOT NULL, -- Central / Branch / System
        IsActive      BIT            NOT NULL,
        LoadedAtUTC   DATETIME2(0)   NOT NULL CONSTRAINT DF_DimEmployee_LoadedAt DEFAULT SYSUTCDATETIME()
    );
END;
GO

/* ============================================================================
   2. FACT TABLES (Star Schema)
   ============================================================================ */

IF OBJECT_ID(N'dw.FactSales', N'U') IS NULL
BEGIN
    CREATE TABLE dw.FactSales (
        SalesKey         BIGINT         IDENTITY(1,1) NOT NULL CONSTRAINT PK_FactSales PRIMARY KEY,
        OrderDetailId    INT            NOT NULL CONSTRAINT UQ_FactSales_OrderDetailId UNIQUE,
        OrderId          INT            NOT NULL,
        OrderCode        VARCHAR(30)    NOT NULL,
        OrderStatus      VARCHAR(15)    NOT NULL CONSTRAINT DF_FactSales_Status DEFAULT 'Completed',
        SalesChannel     NVARCHAR(30)   NOT NULL CONSTRAINT DF_FactSales_Channel DEFAULT N'Tại cửa hàng',
        PaymentMethod    NVARCHAR(30)   NOT NULL CONSTRAINT DF_FactSales_Payment DEFAULT N'Tiền mặt',
        DateKey          INT            NOT NULL CONSTRAINT FK_FactSales_DimDate REFERENCES dw.DimDate(DateKey),
        OrderHourVN      TINYINT        NOT NULL CONSTRAINT DF_FactSales_Hour DEFAULT 9,
        ProductKey       INT            NOT NULL CONSTRAINT FK_FactSales_DimProduct REFERENCES dw.DimProduct(ProductKey),
        StoreKey         INT            NOT NULL CONSTRAINT FK_FactSales_DimStore REFERENCES dw.DimStore(StoreKey),
        CustomerKey      INT            NOT NULL CONSTRAINT FK_FactSales_DimCustomer REFERENCES dw.DimCustomer(CustomerKey),
        EmployeeKey      INT            NOT NULL CONSTRAINT FK_FactSales_DimEmployee REFERENCES dw.DimEmployee(EmployeeKey),
        Quantity         INT            NOT NULL,
        UnitPrice        DECIMAL(18,2)  NOT NULL,
        UnitCost         DECIMAL(18,2)  NULL,
        GrossAmount      DECIMAL(18,2)  NOT NULL,
        DiscountAmount   DECIMAL(18,2)  NOT NULL,
        NetRevenue       DECIMAL(18,2)  NOT NULL,
        COGS             DECIMAL(18,2)  NULL,
        GrossProfit      DECIMAL(18,2)  NULL,
        CompletedAtVN    DATETIME2(0)   NOT NULL
    );
    CREATE INDEX IX_FactSales_DateStore ON dw.FactSales(DateKey, StoreKey);
    CREATE INDEX IX_FactSales_Product ON dw.FactSales(ProductKey);
END;
GO
-- Idempotent upgrade if FactSales already existed without BI extension columns
IF COL_LENGTH(N'dw.FactSales', N'OrderStatus') IS NULL ALTER TABLE dw.FactSales ADD OrderStatus VARCHAR(15) NOT NULL CONSTRAINT DF_FactSales_Status_U DEFAULT 'Completed';
IF COL_LENGTH(N'dw.FactSales', N'SalesChannel') IS NULL ALTER TABLE dw.FactSales ADD SalesChannel NVARCHAR(30) NOT NULL CONSTRAINT DF_FactSales_Channel_U DEFAULT N'Tại cửa hàng';
IF COL_LENGTH(N'dw.FactSales', N'PaymentMethod') IS NULL ALTER TABLE dw.FactSales ADD PaymentMethod NVARCHAR(30) NOT NULL CONSTRAINT DF_FactSales_Payment_U DEFAULT N'Tiền mặt';
IF COL_LENGTH(N'dw.FactSales', N'OrderHourVN') IS NULL ALTER TABLE dw.FactSales ADD OrderHourVN TINYINT NOT NULL CONSTRAINT DF_FactSales_Hour_U DEFAULT 9;
IF COL_LENGTH(N'dw.FactSales', N'UnitCost') IS NULL ALTER TABLE dw.FactSales ADD UnitCost DECIMAL(18,2) NULL;
IF COL_LENGTH(N'dw.FactSales', N'COGS') IS NULL ALTER TABLE dw.FactSales ADD COGS DECIMAL(18,2) NULL;
IF COL_LENGTH(N'dw.FactSales', N'GrossProfit') IS NULL ALTER TABLE dw.FactSales ADD GrossProfit DECIMAL(18,2) NULL;
GO

IF OBJECT_ID(N'dw.FactCentralIntake', N'U') IS NULL
BEGIN
    CREATE TABLE dw.FactCentralIntake (
        IntakeKey        BIGINT         IDENTITY(1,1) NOT NULL CONSTRAINT PK_FactCentralIntake PRIMARY KEY,
        ReceiptDetailId  INT            NOT NULL CONSTRAINT UQ_FactCentralIntake_DetailId UNIQUE,
        ReceiptId        INT            NOT NULL,
        ReceiptCode      VARCHAR(30)    NOT NULL,
        DateKey          INT            NOT NULL CONSTRAINT FK_FactCentralIntake_DimDate REFERENCES dw.DimDate(DateKey),
        ProductKey       INT            NOT NULL CONSTRAINT FK_FactCentralIntake_DimProduct REFERENCES dw.DimProduct(ProductKey),
        WarehouseKey     INT            NOT NULL CONSTRAINT FK_FactCentralIntake_DimWarehouse REFERENCES dw.DimWarehouse(WarehouseKey),
        EmployeeKey      INT            NOT NULL CONSTRAINT FK_FactCentralIntake_DimEmployee REFERENCES dw.DimEmployee(EmployeeKey),
        Quantity         INT            NOT NULL,
        UnitCost         DECIMAL(18,2)  NOT NULL,
        TotalCost        DECIMAL(18,2)  NOT NULL,
        UnitSnapshot     NVARCHAR(30)   NULL,
        ExpiryDate       DATE           NULL,
        ConfirmedAtVN    DATETIME2(0)   NOT NULL
    );
    CREATE INDEX IX_FactCentralIntake_Date ON dw.FactCentralIntake(DateKey);
END;
GO

IF OBJECT_ID(N'dw.FactBranchTransfer', N'U') IS NULL
BEGIN
    CREATE TABLE dw.FactBranchTransfer (
        TransferKey         BIGINT         IDENTITY(1,1) NOT NULL CONSTRAINT PK_FactBranchTransfer PRIMARY KEY,
        TransferId          INT            NOT NULL,
        LotId               INT            NOT NULL,
        TransferCode        VARCHAR(30)    NOT NULL,
        LotCode             VARCHAR(40)    NOT NULL,
        DateKey             INT            NOT NULL CONSTRAINT FK_FactBranchTransfer_DimDate REFERENCES dw.DimDate(DateKey),
        ProductKey          INT            NOT NULL CONSTRAINT FK_FactBranchTransfer_DimProduct REFERENCES dw.DimProduct(ProductKey),
        SourceWarehouseKey  INT            NOT NULL CONSTRAINT FK_FactBranchTransfer_SourceWh REFERENCES dw.DimWarehouse(WarehouseKey),
        DestWarehouseKey    INT            NOT NULL CONSTRAINT FK_FactBranchTransfer_DestWh REFERENCES dw.DimWarehouse(WarehouseKey),
        DestStoreKey        INT            NOT NULL CONSTRAINT FK_FactBranchTransfer_DestStore REFERENCES dw.DimStore(StoreKey),
        EmployeeKey         INT            NOT NULL CONSTRAINT FK_FactBranchTransfer_DimEmployee REFERENCES dw.DimEmployee(EmployeeKey),
        Quantity            INT            NOT NULL,
        UnitCost            DECIMAL(18,2)  NOT NULL,
        TransferValue       DECIMAL(18,2)  NOT NULL, -- Giá vốn điều chuyển nội bộ, không cộng vào doanh thu
        ReceivedAtVN        DATETIME2(0)   NOT NULL,
        CONSTRAINT UQ_FactBranchTransfer_TransferLot UNIQUE (TransferId, LotId)
    );
    CREATE INDEX IX_FactBranchTransfer_DateStore ON dw.FactBranchTransfer(DateKey, DestStoreKey);
END;
GO

IF OBJECT_ID(N'dw.FactInventorySnapshot', N'U') IS NULL
BEGIN
    CREATE TABLE dw.FactInventorySnapshot (
        SnapshotKey      BIGINT       IDENTITY(1,1) NOT NULL CONSTRAINT PK_FactInventorySnapshot PRIMARY KEY,
        SnapshotDateKey  INT          NOT NULL CONSTRAINT FK_FactInvSnap_DimDate REFERENCES dw.DimDate(DateKey),
        WarehouseKey     INT          NOT NULL CONSTRAINT FK_FactInvSnap_DimWarehouse REFERENCES dw.DimWarehouse(WarehouseKey),
        StoreKey         INT          NULL     CONSTRAINT FK_FactInvSnap_DimStore REFERENCES dw.DimStore(StoreKey),
        ProductKey       INT          NOT NULL CONSTRAINT FK_FactInvSnap_DimProduct REFERENCES dw.DimProduct(ProductKey),
        OnHandQty        BIGINT       NOT NULL,
        ReservedQty      BIGINT       NOT NULL,
        ShippingQty      BIGINT       NOT NULL,
        AvailableQty     BIGINT       NOT NULL,
        UsableQty        BIGINT       NOT NULL,
        MinThreshold     INT          NULL,
        MaxThreshold     INT          NULL,
        IsConfigured     BIT          NOT NULL,
        Expiring7DaysQty BIGINT       NOT NULL,
        ExpiredQty       BIGINT       NOT NULL,
        AlertStatus      VARCHAR(20)  NOT NULL, -- Red / Yellow / Green / Unconfigured
        CONSTRAINT UQ_FactInvSnap UNIQUE (SnapshotDateKey, WarehouseKey, ProductKey)
    );
END;
GO

IF OBJECT_ID(N'dw.FactInventoryMovement', N'U') IS NULL
BEGIN
    CREATE TABLE dw.FactInventoryMovement (
        MovementKey      BIGINT       IDENTITY(1,1) NOT NULL CONSTRAINT PK_FactInventoryMovement PRIMARY KEY,
        MovementId       BIGINT       NOT NULL CONSTRAINT UQ_FactInvMov_Id UNIQUE,
        DateKey          INT          NOT NULL CONSTRAINT FK_FactInvMov_DimDate REFERENCES dw.DimDate(DateKey),
        WarehouseKey     INT          NOT NULL CONSTRAINT FK_FactInvMov_DimWarehouse REFERENCES dw.DimWarehouse(WarehouseKey),
        StoreKey         INT          NULL     CONSTRAINT FK_FactInvMov_DimStore REFERENCES dw.DimStore(StoreKey),
        ProductKey       INT          NOT NULL CONSTRAINT FK_FactInvMov_DimProduct REFERENCES dw.DimProduct(ProductKey),
        EmployeeKey      INT          NULL     CONSTRAINT FK_FactInvMov_DimEmployee REFERENCES dw.DimEmployee(EmployeeKey),
        MovementType     VARCHAR(20)  NOT NULL,
        QuantityDelta    INT          NOT NULL,
        LotBalanceAfter  INT          NOT NULL,
        DocumentCode     VARCHAR(40)  NULL,
        OccurredAtVN     DATETIME2(0) NOT NULL
    );
    CREATE INDEX IX_FactInvMov_DateWh ON dw.FactInventoryMovement(DateKey, WarehouseKey);
END;
GO

/* ============================================================================
   3. ETL AUDIT & RECONCILIATION LOG
   ============================================================================ */

IF OBJECT_ID(N'etl.BatchLog', N'U') IS NULL
BEGIN
    CREATE TABLE etl.BatchLog (
        BatchId               INT            IDENTITY(1,1) NOT NULL CONSTRAINT PK_EtlBatchLog PRIMARY KEY,
        SourceDatabase        SYSNAME        NOT NULL,
        StartedAtUTC          DATETIME2(0)   NOT NULL CONSTRAINT DF_EtlBatchLog_Start DEFAULT SYSUTCDATETIME(),
        CompletedAtUTC        DATETIME2(0)   NULL,
        Status                VARCHAR(20)    NOT NULL, -- Running / Success / Failed
        DimRowsLoaded         INT            NOT NULL CONSTRAINT DF_EtlBatchLog_Dim DEFAULT 0,
        FactSalesRows         INT            NOT NULL CONSTRAINT DF_EtlBatchLog_Sales DEFAULT 0,
        FactIntakeRows        INT            NOT NULL CONSTRAINT DF_EtlBatchLog_Intake DEFAULT 0,
        FactTransferRows      INT            NOT NULL CONSTRAINT DF_EtlBatchLog_Transfer DEFAULT 0,
        FactMovementRows      INT            NOT NULL CONSTRAINT DF_EtlBatchLog_Mov DEFAULT 0,
        FactSnapshotRows      INT            NOT NULL CONSTRAINT DF_EtlBatchLog_Snap DEFAULT 0,
        OltpCompletedOrders   INT            NULL,
        DwCompletedOrders     INT            NULL,
        OltpRevenue           DECIMAL(18,2)  NULL,
        DwRevenue             DECIMAL(18,2)  NULL,
        OltpIntakeTotal       DECIMAL(18,2)  NULL,
        DwIntakeTotal         DECIMAL(18,2)  NULL,
        OltpTransferValue     DECIMAL(18,2)  NULL,
        DwTransferValue       DECIMAL(18,2)  NULL,
        ReconciliationPassed  BIT            NULL,
        ErrorMessage          NVARCHAR(1000) NULL
    );
END;
GO
