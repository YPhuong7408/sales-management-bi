/* ============================================================================
   02_Create_ETL_Procedures.sql
   Thủ tục ETL (Extract - Transform - Load) & Đối soát tự động OLTP <-> DW
   Hỗ trợ chạy độc lập bằng SQL hoặc gọi từ SSIS Package (Load_QuanLyBanHangBI_DW.dtsx)
   ============================================================================ */

USE [QuanLyBanHangBI_DW];
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
SET ANSI_WARNINGS ON;
SET ARITHABORT ON;
GO

CREATE OR ALTER PROCEDURE etl.usp_ValidateSourceDatabase
    @SourceDatabase SYSNAME
AS
BEGIN
    SET NOCOUNT ON;
    IF @SourceDatabase NOT IN (N'QuanLyBanHangBI', N'SalesBI_HistoryDemo_2026113002', N'SalesBI_Simulation_25M')
        THROW 56001, N'SourceDatabase không nằm trong danh sách cho phép (QuanLyBanHangBI, SalesBI_HistoryDemo_2026113002 hoặc SalesBI_Simulation_25M).', 1;
    IF DB_ID(@SourceDatabase) IS NULL
        THROW 56002, N'Database nguồn không tồn tại trên SQL Server.', 1;
END;
GO

CREATE OR ALTER PROCEDURE etl.usp_LoadDimensions
    @SourceDatabase SYSNAME = N'QuanLyBanHangBI',
    @RowsAffected   INT OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    EXEC etl.usp_ValidateSourceDatabase @SourceDatabase;

    DECLARE @db NVARCHAR(258) = QUOTENAME(@SourceDatabase);
    DECLARE @sql NVARCHAR(MAX);
    DECLARE @total INT = 0, @changed INT;

    -- 1. DimStore (MERGE)
    SET @sql = N'
    MERGE dw.DimStore AS tgt
    USING (
        SELECT MaCuaHang, KyHieuCuaHang, TenCuaHang, DiaChi, DangHoatDong
        FROM ' + @db + N'.dbo.CuaHang
    ) AS src ON tgt.StoreId = src.MaCuaHang
    WHEN MATCHED THEN UPDATE SET
        StoreCode = src.KyHieuCuaHang, StoreName = src.TenCuaHang,
        Address = src.DiaChi, IsActive = src.DangHoatDong, LoadedAtUTC = SYSUTCDATETIME()
    WHEN NOT MATCHED THEN INSERT (StoreId, StoreCode, StoreName, Address, IsActive)
        VALUES (src.MaCuaHang, src.KyHieuCuaHang, src.TenCuaHang, src.DiaChi, src.DangHoatDong);';
    SET @sql += N' SET @n=@@ROWCOUNT;';
    EXEC sp_executesql @sql,N'@n int OUTPUT',@changed OUTPUT;
    SET @total += @changed;

    -- 2. DimWarehouse (MERGE)
    SET @sql = N'
    MERGE dw.DimWarehouse AS tgt
    USING (
        SELECT MaKho, KyHieuKho, TenKho, LoaiKho, MaCuaHang, DiaChi, DangHoatDong
        FROM ' + @db + N'.dbo.Kho
    ) AS src ON tgt.WarehouseId = src.MaKho
    WHEN MATCHED THEN UPDATE SET
        WarehouseCode = src.KyHieuKho, WarehouseName = src.TenKho, WarehouseType = src.LoaiKho,
        StoreId = src.MaCuaHang, Address = src.DiaChi, IsActive = src.DangHoatDong, LoadedAtUTC = SYSUTCDATETIME()
    WHEN NOT MATCHED THEN INSERT (WarehouseId, WarehouseCode, WarehouseName, WarehouseType, StoreId, Address, IsActive)
        VALUES (src.MaKho, src.KyHieuKho, src.TenKho, src.LoaiKho, src.MaCuaHang, src.DiaChi, src.DangHoatDong);';
    SET @sql += N' SET @n=@@ROWCOUNT;';
    EXEC sp_executesql @sql,N'@n int OUTPUT',@changed OUTPUT;
    SET @total += @changed;

    -- 3. DimProduct (MERGE with NhomSanPham)
    SET @sql = N'
    MERGE dw.DimProduct AS tgt
    USING (
        SELECT p.MaSanPham, p.MaHangHoa, p.TenSanPham, p.MaNhomSanPham,
               n.TenNhomSanPham, n.NhomChinh, p.ThuongHieu, p.DonViTinh,
               p.DungTich, p.QuyCach, p.GiaBan, p.NguongNhapLai, p.DangHoatDong
        FROM ' + @db + N'.dbo.SanPham p
        JOIN ' + @db + N'.dbo.NhomSanPham n ON n.MaNhomSanPham = p.MaNhomSanPham
    ) AS src ON tgt.ProductId = src.MaSanPham
    WHEN MATCHED THEN UPDATE SET
        Sku = src.MaHangHoa, ProductName = src.TenSanPham, CategoryId = src.MaNhomSanPham,
        CategoryName = src.TenNhomSanPham, MainGroup = src.NhomChinh, Brand = src.ThuongHieu,
        Unit = src.DonViTinh, Capacity = src.DungTich, Pack = src.QuyCach,
        CurrentSalePrice = src.GiaBan, ReorderLevel = src.NguongNhapLai, IsActive = src.DangHoatDong,
        LoadedAtUTC = SYSUTCDATETIME()
    WHEN NOT MATCHED THEN INSERT (
        ProductId, Sku, ProductName, CategoryId, CategoryName, MainGroup,
        Brand, Unit, Capacity, Pack, CurrentSalePrice, ReorderLevel, IsActive
    ) VALUES (
        src.MaSanPham, src.MaHangHoa, src.TenSanPham, src.MaNhomSanPham, src.TenNhomSanPham, src.NhomChinh,
        src.ThuongHieu, src.DonViTinh, src.DungTich, src.QuyCach, src.GiaBan, src.NguongNhapLai, src.DangHoatDong
    );';
    SET @sql += N' SET @n=@@ROWCOUNT;';
    EXEC sp_executesql @sql,N'@n int OUTPUT',@changed OUTPUT;
    SET @total += @changed;

    -- 4. DimCustomer (MERGE; preserves CustomerKey = 0 KHACH_LE)
    SET @sql = N'
    MERGE dw.DimCustomer AS tgt
    USING (
        SELECT MaKhachHang, KyHieuKhachHang, HoTen, SoDienThoai, ThuDienTu, DiaChi, NgayTao
        FROM ' + @db + N'.dbo.KhachHang
    ) AS src ON tgt.CustomerId = src.MaKhachHang
    WHEN MATCHED THEN UPDATE SET
        CustomerCode = src.KyHieuKhachHang, CustomerName = src.HoTen,
        Phone = src.SoDienThoai, Email = src.ThuDienTu, Address = src.DiaChi,
        CreatedAtUTC = src.NgayTao, LoadedAtUTC = SYSUTCDATETIME()
    WHEN NOT MATCHED THEN INSERT (CustomerId, CustomerCode, CustomerName, Phone, Email, Address, IsAnonymous, CreatedAtUTC)
        VALUES (src.MaKhachHang, src.KyHieuKhachHang, src.HoTen, src.SoDienThoai, src.ThuDienTu, src.DiaChi, 0, src.NgayTao);';
    SET @sql += N' SET @n=@@ROWCOUNT;';
    EXEC sp_executesql @sql,N'@n int OUTPUT',@changed OUTPUT;
    SET @total += @changed;

    -- 5. DimEmployee (MERGE with latest role & work location)
    SET @sql = N'
    MERGE dw.DimEmployee AS tgt
    USING (
        SELECT n.MaNhanVien, n.KyHieuNhanVien, n.HoTen, n.MaCuaHang,
               v.KyHieuVaiTro AS RoleCode, v.TenVaiTro AS RoleName,
               CASE
                   WHEN pc.MaKho IS NOT NULL THEN ''Central''
                   WHEN n.MaCuaHang IS NOT NULL THEN ''Branch''
                   ELSE ''System''
               END AS WorkLocation,
               n.DangHoatDong
        FROM ' + @db + N'.dbo.NhanVien n
        OUTER APPLY (
            SELECT TOP(1) t.MaTaiKhoan, t.MaVaiTro
            FROM ' + @db + N'.dbo.TaiKhoan t
            WHERE t.MaNhanVien = n.MaNhanVien
            ORDER BY t.DangHoatDong DESC, t.MaTaiKhoan DESC
        ) tk
        LEFT JOIN ' + @db + N'.dbo.VaiTro v ON v.MaVaiTro = tk.MaVaiTro
        LEFT JOIN ' + @db + N'.dbo.PhanCongKhoTong pc ON pc.MaTaiKhoan = tk.MaTaiKhoan AND pc.DangHoatDong = 1
    ) AS src ON tgt.EmployeeId = src.MaNhanVien
    WHEN MATCHED THEN UPDATE SET
        EmployeeCode = src.KyHieuNhanVien, EmployeeName = src.HoTen, StoreId = src.MaCuaHang,
        RoleCode = src.RoleCode, RoleName = src.RoleName, WorkLocation = src.WorkLocation,
        IsActive = src.DangHoatDong, LoadedAtUTC = SYSUTCDATETIME()
    WHEN NOT MATCHED THEN INSERT (EmployeeId, EmployeeCode, EmployeeName, StoreId, RoleCode, RoleName, WorkLocation, IsActive)
        VALUES (src.MaNhanVien, src.KyHieuNhanVien, src.HoTen, src.MaCuaHang, src.RoleCode, src.RoleName, src.WorkLocation, src.DangHoatDong);';
    SET @sql += N' SET @n=@@ROWCOUNT;';
    EXEC sp_executesql @sql,N'@n int OUTPUT',@changed OUTPUT;
    SET @total += @changed;

    SET @RowsAffected = @total;
END;
GO

CREATE OR ALTER PROCEDURE etl.usp_LoadFacts
    @SourceDatabase    SYSNAME = N'QuanLyBanHangBI',
    @SalesRows         INT OUTPUT,
    @IntakeRows        INT OUTPUT,
    @TransferRows      INT OUTPUT,
    @MovementRows      INT OUTPUT,
    @SnapshotRows      INT OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    EXEC etl.usp_ValidateSourceDatabase @SourceDatabase;

    DECLARE @db NVARCHAR(258) = QUOTENAME(@SourceDatabase);
    DECLARE @sql NVARCHAR(MAX);
    DECLARE @todayVN DATE = CONVERT(DATE, DATEADD(HOUR, 7, SYSUTCDATETIME()));
    IF @SourceDatabase = N'SalesBI_Simulation_25M'
    BEGIN
        SET @sql = N'SELECT @d=CONVERT(date,DATEADD(hour,7,MAX(NgayHoanTat))) FROM '+@db+N'.dbo.DonHangBan WHERE TrangThai=''Completed'';';
        EXEC sp_executesql @sql,N'@d date OUTPUT',@todayVN OUTPUT;
        IF @todayVN IS NULL THROW 56003, 'Missing simulation cutoff', 1;
    END;
    DECLARE @todayKey INT = YEAR(@todayVN) * 10000 + MONTH(@todayVN) * 100 + DAY(@todayVN);

    -- Clean reload of Facts to guarantee 100% idempotency and exact source alignment
    DELETE FROM dw.FactSales;
    DELETE FROM dw.FactCentralIntake;
    DELETE FROM dw.FactBranchTransfer;
    DELETE FROM dw.FactInventoryMovement;
    DELETE FROM dw.FactInventorySnapshot WHERE SnapshotDateKey = @todayKey;

    -- 1. FactSales (supports both OLTP standard schema and Simulation 25M BI-extended schema)
    DECLARE @hasExt BIT = 0;
    DECLARE @checkSql NVARCHAR(500) = N'SELECT @out = CASE WHEN COL_LENGTH(N''' + @SourceDatabase + N'.dbo.ChiTietDonHangBan'', N''GiaVon'') IS NOT NULL THEN 1 ELSE 0 END;';
    EXEC sp_executesql @checkSql, N'@out BIT OUTPUT', @out = @hasExt OUTPUT;

    IF @hasExt = 1
    BEGIN
        -- Exact allocation of order-level GiamGiaToanDon across lines so SUM(NetRevenue) = SUM(DonHangBan.TongTien) with 0.00 diff
        SET @sql = N'
        WITH Lines AS (
            SELECT
                d.MaChiTietDonHangBan,
                h.MaDonHangBan,
                h.SoDonHang,
                h.TrangThai,
                h.KenhBan,
                h.PhuongThucThanhToan,
                DATEADD(HOUR, 7, COALESCE(h.NgayHoanTat, h.NgayTao)) AS EventTimeVN,
                dp.ProductKey,
                ds.StoreKey,
                COALESCE(dc.CustomerKey, 0) AS CustomerKey,
                de.EmployeeKey,
                d.SoLuong,
                d.DonGiaBan,
                d.GiaVon,
                CONVERT(DECIMAL(18,2), CONVERT(DECIMAL(18,2), d.SoLuong) * d.DonGiaBan) AS GrossAmount,
                d.TienGiamGia AS LineDiscount,
                d.ThanhTien AS LineAfterLineDisc,
                h.GiamGiaToanDon,
                SUM(d.ThanhTien) OVER (PARTITION BY h.MaDonHangBan) AS OrderLineSum,
                ROW_NUMBER() OVER (PARTITION BY h.MaDonHangBan ORDER BY d.MaChiTietDonHangBan) AS rn,
                COUNT(*) OVER (PARTITION BY h.MaDonHangBan) AS cnt
            FROM ' + @db + N'.dbo.DonHangBan h
            JOIN ' + @db + N'.dbo.ChiTietDonHangBan d ON d.MaDonHangBan = h.MaDonHangBan
            JOIN dw.DimProduct dp ON dp.ProductId = d.MaSanPham
            JOIN dw.DimStore ds ON ds.StoreId = h.MaCuaHang
            LEFT JOIN dw.DimCustomer dc ON dc.CustomerId = h.MaKhachHang
            JOIN dw.DimEmployee de ON de.EmployeeId = h.MaNhanVien
            WHERE h.TrangThai IN (''Completed'', ''Cancelled'', ''Returned'')
        ),
        Alloc AS (
            SELECT *,
                CASE
                    WHEN GiamGiaToanDon = 0 OR OrderLineSum = 0 THEN CONVERT(DECIMAL(18,2), 0)
                    WHEN rn < cnt THEN ROUND(GiamGiaToanDon * LineAfterLineDisc / OrderLineSum, 2)
                    ELSE NULL
                END AS BaseAlloc
            FROM Lines
        ),
        FinalAlloc AS (
            SELECT *,
                COALESCE(BaseAlloc, GiamGiaToanDon - COALESCE(SUM(BaseAlloc) OVER (PARTITION BY MaDonHangBan), 0)) AS OrderDiscShare
            FROM Alloc
        )
        INSERT dw.FactSales (
            OrderDetailId, OrderId, OrderCode, OrderStatus, SalesChannel, PaymentMethod,
            DateKey, OrderHourVN, ProductKey, StoreKey, CustomerKey, EmployeeKey,
            Quantity, UnitPrice, UnitCost, GrossAmount, DiscountAmount, NetRevenue, COGS, GrossProfit, CompletedAtVN
        )
        SELECT
            MaChiTietDonHangBan,
            MaDonHangBan,
            SoDonHang,
            TrangThai,
            KenhBan,
            PhuongThucThanhToan,
            YEAR(EventTimeVN) * 10000 + MONTH(EventTimeVN) * 100 + DAY(EventTimeVN),
            DATEPART(HOUR, EventTimeVN),
            ProductKey, StoreKey, CustomerKey, EmployeeKey,
            SoLuong,
            DonGiaBan,
            GiaVon,
            GrossAmount,
            CONVERT(DECIMAL(18,2), LineDiscount + OrderDiscShare),
            CONVERT(DECIMAL(18,2), LineAfterLineDisc - OrderDiscShare),
            CONVERT(DECIMAL(18,2), CONVERT(DECIMAL(18,2), SoLuong) * GiaVon),
            CONVERT(DECIMAL(18,2), (LineAfterLineDisc - OrderDiscShare) - CONVERT(DECIMAL(18,2), SoLuong) * GiaVon),
            EventTimeVN
        FROM FinalAlloc;';
    END
    ELSE
    BEGIN
        SET @sql = N'
        INSERT dw.FactSales (
            OrderDetailId, OrderId, OrderCode, OrderStatus, SalesChannel, PaymentMethod,
            DateKey, OrderHourVN, ProductKey, StoreKey, CustomerKey, EmployeeKey,
            Quantity, UnitPrice, UnitCost, GrossAmount, DiscountAmount, NetRevenue, COGS, GrossProfit, CompletedAtVN
        )
        SELECT
            d.MaChiTietDonHangBan,
            h.MaDonHangBan,
            h.SoDonHang,
            h.TrangThai,
            N''Tại cửa hàng'',
            N''Tiền mặt'',
            YEAR(DATEADD(HOUR, 7, h.NgayHoanTat)) * 10000 + MONTH(DATEADD(HOUR, 7, h.NgayHoanTat)) * 100 + DAY(DATEADD(HOUR, 7, h.NgayHoanTat)),
            DATEPART(HOUR, DATEADD(HOUR, 7, h.NgayHoanTat)),
            dp.ProductKey,
            ds.StoreKey,
            COALESCE(dc.CustomerKey, 0),
            de.EmployeeKey,
            d.SoLuong,
            d.DonGiaBan,
            NULL,
            CONVERT(DECIMAL(18,2), CONVERT(DECIMAL(18,2), d.SoLuong) * d.DonGiaBan),
            d.TienGiamGia,
            d.ThanhTien,
            NULL,
            NULL,
            DATEADD(HOUR, 7, h.NgayHoanTat)
        FROM ' + @db + N'.dbo.DonHangBan h
        JOIN ' + @db + N'.dbo.ChiTietDonHangBan d ON d.MaDonHangBan = h.MaDonHangBan
        JOIN dw.DimProduct dp ON dp.ProductId = d.MaSanPham
        JOIN dw.DimStore ds ON ds.StoreId = h.MaCuaHang
        LEFT JOIN dw.DimCustomer dc ON dc.CustomerId = h.MaKhachHang
        JOIN dw.DimEmployee de ON de.EmployeeId = h.MaNhanVien
        WHERE h.TrangThai = ''Completed'' AND h.NgayHoanTat IS NOT NULL;';
    END;
    SET @sql = LEFT(@sql,LEN(@sql)-1) + N' OPTION(MAXDOP 1, MAX_GRANT_PERCENT=1); SET @n=@@ROWCOUNT;';
    EXEC sp_executesql @sql,N'@n int OUTPUT',@SalesRows OUTPUT;

    -- 2. FactCentralIntake (Confirmed central warehouse receipts only)
    SET @sql = N'
    INSERT dw.FactCentralIntake (
        ReceiptDetailId, ReceiptId, ReceiptCode, DateKey, ProductKey, WarehouseKey, EmployeeKey,
        Quantity, UnitCost, TotalCost, UnitSnapshot, ExpiryDate, ConfirmedAtVN
    )
    SELECT
        d.MaChiTietPhieuNhap,
        h.MaPhieuNhap,
        h.SoPhieuNhap,
        YEAR(DATEADD(HOUR, 7, h.NgayXacNhan)) * 10000 + MONTH(DATEADD(HOUR, 7, h.NgayXacNhan)) * 100 + DAY(DATEADD(HOUR, 7, h.NgayXacNhan)),
        dp.ProductKey,
        dwWh.WarehouseKey,
        de.EmployeeKey,
        d.SoLuong,
        d.DonGiaNhap,
        d.ThanhTien,
        d.DonViTinhSnapshot,
        d.HanSuDung,
        DATEADD(HOUR, 7, h.NgayXacNhan)
    FROM ' + @db + N'.dbo.PhieuNhapHang h
    JOIN ' + @db + N'.dbo.ChiTietPhieuNhap d ON d.MaPhieuNhap = h.MaPhieuNhap
    JOIN dw.DimProduct dp ON dp.ProductId = d.MaSanPham
    JOIN dw.DimWarehouse dwWh ON dwWh.WarehouseId = h.MaKho
    JOIN dw.DimEmployee de ON de.EmployeeId = h.MaNhanVien
    WHERE h.TrangThai = ''Confirmed'' AND h.MaCuaHang IS NULL AND h.NgayXacNhan IS NOT NULL;';
    SET @sql = LEFT(@sql,LEN(@sql)-1) + N' OPTION(MAXDOP 1, MAX_GRANT_PERCENT=1); SET @n=@@ROWCOUNT;';
    EXEC sp_executesql @sql,N'@n int OUTPUT',@IntakeRows OUTPUT;

    -- 3. FactBranchTransfer (Received transfers only; valued at lot DonGiaNhap, internal cost)
    SET @sql = N'
    INSERT dw.FactBranchTransfer (
        TransferId, LotId, TransferCode, LotCode, DateKey, ProductKey,
        SourceWarehouseKey, DestWarehouseKey, DestStoreKey, EmployeeKey,
        Quantity, UnitCost, TransferValue, ReceivedAtVN
    )
    SELECT
        h.MaPhieuChuyen,
        b.MaLo,
        h.SoPhieuChuyen,
        l.MaLoQuanLy,
        YEAR(DATEADD(HOUR, 7, h.NgayNhan)) * 10000 + MONTH(DATEADD(HOUR, 7, h.NgayNhan)) * 100 + DAY(DATEADD(HOUR, 7, h.NgayNhan)),
        dp.ProductKey,
        srcWh.WarehouseKey,
        dstWh.WarehouseKey,
        ds.StoreKey,
        de.EmployeeKey,
        b.SoLuong,
        d.DonGiaNhap,
        CONVERT(DECIMAL(18,2), CONVERT(DECIMAL(18,2), b.SoLuong) * d.DonGiaNhap),
        DATEADD(HOUR, 7, h.NgayNhan)
    FROM ' + @db + N'.dbo.PhieuChuyenKho h
    JOIN ' + @db + N'.dbo.PhanBoLoChuyen b ON b.MaPhieuChuyen = h.MaPhieuChuyen
    JOIN ' + @db + N'.dbo.LoHang l ON l.MaLo = b.MaLo
    JOIN ' + @db + N'.dbo.ChiTietPhieuNhap d ON d.MaChiTietPhieuNhap = l.MaChiTietPhieuNhap
    JOIN dw.DimProduct dp ON dp.ProductId = b.MaSanPham
    JOIN dw.DimWarehouse srcWh ON srcWh.WarehouseId = h.MaKhoNguon
    JOIN dw.DimWarehouse dstWh ON dstWh.WarehouseId = h.MaKhoDich
    JOIN dw.DimStore ds ON ds.StoreId = dstWh.StoreId
    JOIN dw.DimEmployee de ON de.EmployeeId = COALESCE(h.MaNhanVienNhan, h.MaNhanVien)
    WHERE h.TrangThai = ''Received'' AND h.NgayNhan IS NOT NULL;';
    SET @sql = LEFT(@sql,LEN(@sql)-1) + N' OPTION(MAXDOP 1, MAX_GRANT_PERCENT=1); SET @n=@@ROWCOUNT;';
    EXEC sp_executesql @sql,N'@n int OUTPUT',@TransferRows OUTPUT;

    -- 4. FactInventoryMovement (Full stock movement ledger)
    SET @sql = N'
    INSERT dw.FactInventoryMovement (
        MovementId, DateKey, WarehouseKey, StoreKey, ProductKey, EmployeeKey,
        MovementType, QuantityDelta, LotBalanceAfter, DocumentCode, OccurredAtVN
    )
    SELECT
        m.MaBienDongKho,
        YEAR(DATEADD(HOUR, 7, m.ThoiDiemPhatSinh)) * 10000 + MONTH(DATEADD(HOUR, 7, m.ThoiDiemPhatSinh)) * 100 + DAY(DATEADD(HOUR, 7, m.ThoiDiemPhatSinh)),
        dwWh.WarehouseKey,
        ds.StoreKey,
        dp.ProductKey,
        de.EmployeeKey,
        m.LoaiBienDong,
        m.SoLuongThayDoi,
        m.TonSauBienDong,
        COALESCE(pn.SoPhieuNhap, pc.SoPhieuChuyen, dh.SoDonHang, CASE WHEN m.MaKiemKe IS NOT NULL THEN CONCAT(''KK_'', m.MaKiemKe) END),
        DATEADD(HOUR, 7, m.ThoiDiemPhatSinh)
    FROM ' + @db + N'.dbo.LichSuBienDongKho m
    JOIN dw.DimWarehouse dwWh ON dwWh.WarehouseId = m.MaKho
    LEFT JOIN dw.DimStore ds ON ds.StoreId = m.MaCuaHang
    JOIN dw.DimProduct dp ON dp.ProductId = m.MaSanPham
    LEFT JOIN dw.DimEmployee de ON de.EmployeeId = m.MaNhanVien
    LEFT JOIN ' + @db + N'.dbo.PhieuNhapHang pn ON pn.MaPhieuNhap = m.MaPhieuNhap
    LEFT JOIN ' + @db + N'.dbo.PhieuChuyenKho pc ON pc.MaPhieuChuyen = m.MaPhieuChuyen
    LEFT JOIN ' + @db + N'.dbo.DonHangBan dh ON dh.MaDonHangBan = m.MaDonHangBan;';
    SET @sql = LEFT(@sql,LEN(@sql)-1) + N' OPTION(MAXDOP 1, MAX_GRANT_PERCENT=1); SET @n=@@ROWCOUNT;';
    EXEC sp_executesql @sql,N'@n int OUTPUT',@MovementRows OUTPUT;

    -- 5. FactInventorySnapshot (Current day snapshot from vw_TonKhoTheoKho + expiry buckets)
    SET @sql = N'
    INSERT dw.FactInventorySnapshot (
        SnapshotDateKey, WarehouseKey, StoreKey, ProductKey,
        OnHandQty, ReservedQty, ShippingQty, AvailableQty, UsableQty,
        MinThreshold, MaxThreshold, IsConfigured, Expiring7DaysQty, ExpiredQty, AlertStatus
    )
    SELECT
        @pTodayKey,
        dwWh.WarehouseKey,
        ds.StoreKey,
        dp.ProductKey,
        t.TonGhiSo,
        t.GiuCho,
        t.DangGiao,
        t.KhaDung,
        t.CoTheXuat,
        CASE WHEN t.DaCauHinh = 1 THEN t.NguongThap ELSE NULL END,
        CASE WHEN t.DaCauHinh = 1 THEN t.NguongCao ELSE NULL END,
        t.DaCauHinh,
        COALESCE(e.ExpiringQty, 0),
        COALESCE(e.ExpiredQty, 0),
        CASE
            WHEN t.DaCauHinh = 0 THEN ''Unconfigured''
            WHEN t.KhaDung <= t.NguongThap THEN ''Red''
            WHEN t.KhaDung <= CEILING(CONVERT(DECIMAL(20,2), t.NguongThap) * 1.2) THEN ''Yellow''
            ELSE ''Green''
        END
    FROM ' + @db + N'.dbo.vw_TonKhoTheoKho t
    JOIN dw.DimWarehouse dwWh ON dwWh.WarehouseId = t.MaKho
    LEFT JOIN dw.DimStore ds ON ds.StoreId = t.MaCuaHang
    JOIN dw.DimProduct dp ON dp.ProductId = t.MaSanPham
    OUTER APPLY (
        SELECT
            SUM(CASE WHEN d.HanSuDung >= @pTodayVN AND d.HanSuDung <= DATEADD(DAY, 7, @pTodayVN) THEN CONVERT(BIGINT, b.SoLuong) ELSE 0 END) AS ExpiringQty,
            SUM(CASE WHEN d.HanSuDung < @pTodayVN THEN CONVERT(BIGINT, b.SoLuong) ELSE 0 END) AS ExpiredQty
        FROM ' + @db + N'.dbo.TonKhoLo b
        JOIN ' + @db + N'.dbo.LoHang l ON l.MaLo = b.MaLo
        JOIN ' + @db + N'.dbo.ChiTietPhieuNhap d ON d.MaChiTietPhieuNhap = l.MaChiTietPhieuNhap
        WHERE b.MaKho = t.MaKho AND l.MaSanPham = t.MaSanPham AND b.SoLuong > 0
    ) e OPTION(MAXDOP 1, MAX_GRANT_PERCENT=1); SET @n=@@ROWCOUNT;';
    EXEC sp_executesql @sql, N'@pTodayKey INT, @pTodayVN DATE, @n int OUTPUT', @todayKey, @todayVN, @SnapshotRows OUTPUT;
END;
GO

CREATE OR ALTER PROCEDURE etl.usp_RunFullETL
    @SourceDatabase SYSNAME = N'QuanLyBanHangBI'
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    EXEC etl.usp_ValidateSourceDatabase @SourceDatabase;

    DECLARE @batchId INT;
    INSERT etl.BatchLog (SourceDatabase, Status) VALUES (@SourceDatabase, 'Running');
    SET @batchId = SCOPE_IDENTITY();

    BEGIN TRY
        DECLARE @dimRows INT = 0, @salesRows INT = 0, @intakeRows INT = 0, @transferRows INT = 0, @movRows INT = 0, @snapRows INT = 0;

        EXEC etl.usp_LoadDimensions @SourceDatabase = @SourceDatabase, @RowsAffected = @dimRows OUTPUT;
        EXEC etl.usp_LoadFacts
            @SourceDatabase = @SourceDatabase,
            @SalesRows = @salesRows OUTPUT,
            @IntakeRows = @intakeRows OUTPUT,
            @TransferRows = @transferRows OUTPUT,
            @MovementRows = @movRows OUTPUT,
            @SnapshotRows = @snapRows OUTPUT;

        -- Reconciliation: OLTP vs DW
        DECLARE @db NVARCHAR(258) = QUOTENAME(@SourceDatabase);
        DECLARE @oltpOrders INT, @oltpRev DECIMAL(18,2), @oltpIntake DECIMAL(18,2), @oltpTransfer DECIMAL(18,2);
        DECLARE @sql NVARCHAR(MAX) = N'
            SELECT
                @oOrders = (SELECT COUNT(*) FROM ' + @db + N'.dbo.DonHangBan WHERE TrangThai = ''Completed''),
                @oRev = (SELECT COALESCE(SUM(TongTien), 0) FROM ' + @db + N'.dbo.DonHangBan WHERE TrangThai = ''Completed''),
                @oIntake = (SELECT COALESCE(SUM(TongTien), 0) FROM ' + @db + N'.dbo.PhieuNhapHang WHERE TrangThai = ''Confirmed'' AND MaCuaHang IS NULL),
                @oTransfer = (SELECT COALESCE(SUM(CONVERT(DECIMAL(18,2), b.SoLuong) * d.DonGiaNhap), 0)
                              FROM ' + @db + N'.dbo.PhieuChuyenKho h
                              JOIN ' + @db + N'.dbo.PhanBoLoChuyen b ON b.MaPhieuChuyen = h.MaPhieuChuyen
                              JOIN ' + @db + N'.dbo.LoHang l ON l.MaLo = b.MaLo
                              JOIN ' + @db + N'.dbo.ChiTietPhieuNhap d ON d.MaChiTietPhieuNhap = l.MaChiTietPhieuNhap
                              WHERE h.TrangThai = ''Received'');';
        EXEC sp_executesql @sql,
            N'@oOrders INT OUTPUT, @oRev DECIMAL(18,2) OUTPUT, @oIntake DECIMAL(18,2) OUTPUT, @oTransfer DECIMAL(18,2) OUTPUT',
            @oOrders = @oltpOrders OUTPUT, @oRev = @oltpRev OUTPUT, @oIntake = @oltpIntake OUTPUT, @oTransfer = @oltpTransfer OUTPUT;

        DECLARE @dwOrders INT = (SELECT COUNT(DISTINCT OrderId) FROM dw.FactSales WHERE OrderStatus = 'Completed');
        DECLARE @dwRev DECIMAL(18,2) = (SELECT COALESCE(SUM(NetRevenue), 0) FROM dw.FactSales WHERE OrderStatus = 'Completed');
        DECLARE @dwIntake DECIMAL(18,2) = (SELECT COALESCE(SUM(TotalCost), 0) FROM dw.FactCentralIntake);
        DECLARE @dwTransfer DECIMAL(18,2) = (SELECT COALESCE(SUM(TransferValue), 0) FROM dw.FactBranchTransfer);
        DECLARE @passed BIT = CASE
            WHEN @oltpOrders = @dwOrders AND @oltpRev = @dwRev AND @oltpIntake = @dwIntake AND @oltpTransfer = @dwTransfer THEN 1
            ELSE 0
        END;

        UPDATE etl.BatchLog
        SET CompletedAtUTC = SYSUTCDATETIME(),
            Status = CASE WHEN @passed = 1 THEN 'Success' ELSE 'Failed' END,
            DimRowsLoaded = @dimRows,
            FactSalesRows = @salesRows,
            FactIntakeRows = @intakeRows,
            FactTransferRows = @transferRows,
            FactMovementRows = @movRows,
            FactSnapshotRows = @snapRows,
            OltpCompletedOrders = @oltpOrders,
            DwCompletedOrders = @dwOrders,
            OltpRevenue = @oltpRev,
            DwRevenue = @dwRev,
            OltpIntakeTotal = @oltpIntake,
            DwIntakeTotal = @dwIntake,
            OltpTransferValue = @oltpTransfer,
            DwTransferValue = @dwTransfer,
            ReconciliationPassed = @passed,
            ErrorMessage = CASE WHEN @passed = 0 THEN N'Chênh lệch đối soát OLTP vs DW' ELSE NULL END
        WHERE BatchId = @batchId;

        IF @passed = 0 THROW 56099, N'Đối soát ETL OLTP vs DW thất bại.', 1;

        SELECT * FROM etl.BatchLog WHERE BatchId = @batchId;
    END TRY
    BEGIN CATCH
        IF XACT_STATE() = -1 THROW;
        UPDATE etl.BatchLog
        SET CompletedAtUTC = SYSUTCDATETIME(),
            Status = 'Failed',
            ReconciliationPassed = 0,
            ErrorMessage = LEFT(ERROR_MESSAGE(), 1000)
        WHERE BatchId = @batchId;
        THROW;
    END CATCH
END;
GO
