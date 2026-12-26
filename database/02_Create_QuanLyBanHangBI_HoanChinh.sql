/*
  CSDL QUAN LY BAN HANG TICH HOP BI - SCHEMA TIENG VIET HOAN CHINH
  Dung database moi, rong, khong nap chi nhanh/san pham/khach hang/giao dich mau.
  Co cac vai tro he thong va mot kho tong co dinh de cac module kho hoat dong.
  Khong DROP/ghi de database da co bang dbo.VaiTro.

  Quyen runtime duoc cap cho database role [salesbi_runtime]. Sau khi tao SQL login
  rieng cho backend, DBA can map user database vao role nay. Khong dat mat khau trong file.
  Vi du sau khi DBA da tao SQL login rieng cho backend:
    CREATE USER [backend_login] FOR LOGIN [backend_login];
    ALTER ROLE [salesbi_runtime] ADD MEMBER [backend_login];
  Khong chay file nay tren database co du lieu. File co chuong trinh guard dung neu schema da ton tai.
*/
USE master;
GO
IF DB_ID(N'QuanLyBanHangBI') IS NULL CREATE DATABASE [QuanLyBanHangBI];
GO
USE [QuanLyBanHangBI];
GO
IF OBJECT_ID(N'dbo.VaiTro',N'U') IS NOT NULL
  THROW 56001,N'Database da co schema. Dung de bao toan du lieu hien co.',1;
GO
IF DATABASE_PRINCIPAL_ID(N'salesbi_runtime') IS NULL CREATE ROLE [salesbi_runtime];
GO
BEGIN TRANSACTION;
GO
/* I. DANH MUC / TAI KHOAN */
CREATE TABLE dbo.VaiTro (
    MaVaiTro INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_VaiTro PRIMARY KEY,
    KyHieuVaiTro VARCHAR(30) NOT NULL CONSTRAINT UQ_VaiTro_Code UNIQUE,
    TenVaiTro NVARCHAR(100) NOT NULL
);
GO
CREATE TABLE dbo.CuaHang (
    MaCuaHang INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_CuaHang PRIMARY KEY,
    KyHieuCuaHang VARCHAR(20) NOT NULL CONSTRAINT UQ_CuaHang_Code UNIQUE,
    TenCuaHang NVARCHAR(150) NOT NULL,
    DiaChi NVARCHAR(255) NULL,
    DangHoatDong BIT NOT NULL CONSTRAINT DF_CuaHang_Active DEFAULT (1)
);
GO
CREATE TABLE dbo.NhanVien (
    MaNhanVien INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_NhanVien PRIMARY KEY,
    KyHieuNhanVien VARCHAR(20) NOT NULL CONSTRAINT UQ_NhanVien_Code UNIQUE,
    HoTen NVARCHAR(120) NOT NULL,
    MaCuaHang INT NULL,
    SoDienThoai VARCHAR(20) NULL,
    DangHoatDong BIT NOT NULL CONSTRAINT DF_NhanVien_Active DEFAULT (1),
    CONSTRAINT FK_NhanVien_CuaHang FOREIGN KEY (MaCuaHang) REFERENCES dbo.CuaHang(MaCuaHang)
);
GO
CREATE TABLE dbo.TaiKhoan (
    MaTaiKhoan INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_TaiKhoan PRIMARY KEY,
    TenDangNhap VARCHAR(80) NOT NULL CONSTRAINT UQ_TaiKhoan_TenDangNhap UNIQUE,
    MatKhauBam NVARCHAR(255) NOT NULL,
    MaNhanVien INT NOT NULL CONSTRAINT UQ_TaiKhoan_Employee UNIQUE,
    MaVaiTro INT NOT NULL,
    DangHoatDong BIT NOT NULL CONSTRAINT DF_TaiKhoan_Active DEFAULT (1),
    NgayTao DATETIME2(0) NOT NULL CONSTRAINT DF_TaiKhoan_Created DEFAULT SYSUTCDATETIME(),
    CONSTRAINT FK_TaiKhoan_NhanVien FOREIGN KEY (MaNhanVien) REFERENCES dbo.NhanVien(MaNhanVien),
    CONSTRAINT FK_TaiKhoan_VaiTro FOREIGN KEY (MaVaiTro) REFERENCES dbo.VaiTro(MaVaiTro)
);
GO
CREATE TABLE dbo.NhomSanPham (
    MaNhomSanPham INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_Categories PRIMARY KEY,
    TenNhomSanPham NVARCHAR(100) NOT NULL CONSTRAINT UQ_Categories_Name UNIQUE,
    NhomChinh NVARCHAR(100) NOT NULL CONSTRAINT DF_NhomSanPham_NhomChinh DEFAULT N'Khác'
);
GO
CREATE TABLE dbo.SanPham (
    MaSanPham INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_SanPham PRIMARY KEY,
    MaHangHoa VARCHAR(40) NOT NULL CONSTRAINT UQ_SanPham_MaHangHoa UNIQUE,
    TenSanPham NVARCHAR(200) NOT NULL,
    MaNhomSanPham INT NOT NULL,
    DonViTinh NVARCHAR(30) NULL, -- NULL = chua xac dinh don vi, chua duoc ban
    GiaBan DECIMAL(18,2) NULL, -- NULL = chua co gia; khong thay bang 0
    MaThamChieuNguon VARCHAR(40) NULL,
    ThuongHieu NVARCHAR(100) NULL,
    DungTich NVARCHAR(100) NULL,
    QuyCach NVARCHAR(150) NULL,
    NguonThamKhao NVARCHAR(1000) NULL,
    GhiChu NVARCHAR(1000) NULL,
    NguongNhapLai INT NOT NULL CONSTRAINT DF_SanPham_Reorder DEFAULT (10),
    DangHoatDong BIT NOT NULL CONSTRAINT DF_SanPham_Active DEFAULT (1),
    CONSTRAINT FK_SanPham_Categories FOREIGN KEY (MaNhomSanPham) REFERENCES dbo.NhomSanPham(MaNhomSanPham),
    CONSTRAINT CK_SanPham_GiaBan CHECK (GiaBan >= 0),
    CONSTRAINT CK_SanPham_Reorder CHECK (NguongNhapLai >= 0)
);
GO
CREATE UNIQUE INDEX UX_SanPham_MaThamChieuNguon ON dbo.SanPham(MaThamChieuNguon) WHERE MaThamChieuNguon IS NOT NULL;
GO
CREATE TABLE dbo.KhachHang (
    MaKhachHang INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_KhachHang PRIMARY KEY,
    KyHieuKhachHang VARCHAR(20) NOT NULL CONSTRAINT UQ_KhachHang_Code UNIQUE,
    HoTen NVARCHAR(120) NOT NULL,
    SoDienThoai VARCHAR(20) NULL,
    ThuDienTu VARCHAR(120) NULL,
    DiaChi NVARCHAR(255) NULL,
    NgayTao DATETIME2(0) NOT NULL CONSTRAINT DF_KhachHang_Created DEFAULT SYSUTCDATETIME()
);
GO
CREATE UNIQUE INDEX UX_KhachHang_SoDienThoai_NotNull ON dbo.KhachHang(SoDienThoai) WHERE SoDienThoai IS NOT NULL;
GO

/* II. NHAP HANG */
CREATE TABLE dbo.PhieuNhapHang (
    MaPhieuNhap INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_PhieuNhapHang PRIMARY KEY,
    SoPhieuNhap VARCHAR(30) NOT NULL CONSTRAINT UQ_PhieuNhapHang_No UNIQUE,
    MaCuaHang INT NOT NULL,
    MaNhanVien INT NOT NULL,
    TrangThai VARCHAR(15) NOT NULL CONSTRAINT DF_Purchase_TrangThai DEFAULT ('Draft'),
    TongTien DECIMAL(18,2) NOT NULL CONSTRAINT DF_Purchase_Total DEFAULT (0),
    NgayTao DATETIME2(0) NOT NULL CONSTRAINT DF_Purchase_Created DEFAULT SYSUTCDATETIME(),
    NgayXacNhan DATETIME2(0) NULL,
    CONSTRAINT FK_Purchase_CuaHang FOREIGN KEY (MaCuaHang) REFERENCES dbo.CuaHang(MaCuaHang),
    CONSTRAINT FK_Purchase_NhanVien FOREIGN KEY (MaNhanVien) REFERENCES dbo.NhanVien(MaNhanVien),
    CONSTRAINT CK_Purchase_TrangThai CHECK (TrangThai IN ('Draft','Confirmed','Cancelled')),
    CONSTRAINT CK_Purchase_Total CHECK (TongTien >= 0)
);
GO
CREATE TABLE dbo.ChiTietPhieuNhap (
    MaChiTietPhieuNhap INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_PurchaseDetails PRIMARY KEY,
    MaPhieuNhap INT NOT NULL,
    MaSanPham INT NOT NULL,
    SoLuong INT NOT NULL,
    DonGiaNhap DECIMAL(18,2) NOT NULL,
    HanSuDung DATE NULL,
    ThanhTien AS CONVERT(DECIMAL(18,2), SoLuong * DonGiaNhap) PERSISTED,
    CONSTRAINT FK_PurchaseDetails_Receipts FOREIGN KEY (MaPhieuNhap) REFERENCES dbo.PhieuNhapHang(MaPhieuNhap),
    CONSTRAINT FK_PurchaseDetails_SanPham FOREIGN KEY (MaSanPham) REFERENCES dbo.SanPham(MaSanPham),
    CONSTRAINT UQ_PurchaseDetails_Product UNIQUE (MaPhieuNhap, MaSanPham),
    CONSTRAINT CK_PurchaseDetails_SoLuong CHECK (SoLuong > 0),
    CONSTRAINT CK_PurchaseDetails_DonGiaNhap CHECK (DonGiaNhap >= 0)
);
GO

/* III. BAN HANG */
CREATE TABLE dbo.DonHangBan (
    MaDonHangBan INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_DonHangBan PRIMARY KEY,
    SoDonHang VARCHAR(30) NOT NULL CONSTRAINT UQ_DonHangBan_No UNIQUE,
    MaKhachHang INT NULL, -- Khach le khong bat buoc thong tin khach hang
    MaCuaHang INT NOT NULL,
    MaNhanVien INT NOT NULL,
    TrangThai VARCHAR(15) NOT NULL CONSTRAINT DF_Sales_TrangThai DEFAULT ('Draft'),
    TongTien DECIMAL(18,2) NOT NULL CONSTRAINT DF_Sales_Total DEFAULT (0),
    NgayTao DATETIME2(0) NOT NULL CONSTRAINT DF_Sales_Created DEFAULT SYSUTCDATETIME(),
    NgayHoanTat DATETIME2(0) NULL,
    CONSTRAINT FK_Sales_KhachHang FOREIGN KEY (MaKhachHang) REFERENCES dbo.KhachHang(MaKhachHang),
    CONSTRAINT FK_Sales_CuaHang FOREIGN KEY (MaCuaHang) REFERENCES dbo.CuaHang(MaCuaHang),
    CONSTRAINT FK_Sales_NhanVien FOREIGN KEY (MaNhanVien) REFERENCES dbo.NhanVien(MaNhanVien),
    CONSTRAINT CK_Sales_TrangThai CHECK (TrangThai IN ('Draft','Processing','Completed','Cancelled')),
    CONSTRAINT CK_Sales_Total CHECK (TongTien >= 0)
);
GO
CREATE TABLE dbo.ChiTietDonHangBan (
    MaChiTietDonHangBan INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_SalesDetails PRIMARY KEY,
    MaDonHangBan INT NOT NULL,
    MaSanPham INT NOT NULL,
    SoLuong INT NOT NULL,
    DonGiaBan DECIMAL(18,2) NOT NULL,
    TienGiamGia DECIMAL(18,2) NOT NULL CONSTRAINT DF_SalesDetails_Discount DEFAULT (0),
    ThanhTien AS CONVERT(DECIMAL(18,2), SoLuong * DonGiaBan - TienGiamGia) PERSISTED,
    CONSTRAINT FK_SalesDetails_Orders FOREIGN KEY (MaDonHangBan) REFERENCES dbo.DonHangBan(MaDonHangBan),
    CONSTRAINT FK_SalesDetails_SanPham FOREIGN KEY (MaSanPham) REFERENCES dbo.SanPham(MaSanPham),
    CONSTRAINT UQ_SalesDetails_Product UNIQUE (MaDonHangBan, MaSanPham),
    CONSTRAINT CK_SalesDetails_SoLuong CHECK (SoLuong > 0),
    CONSTRAINT CK_SalesDetails_Price CHECK (DonGiaBan >= 0),
    CONSTRAINT CK_SalesDetails_Discount CHECK (TienGiamGia >= 0 AND TienGiamGia <= SoLuong * DonGiaBan)
);
GO

/* IV. TON KHO */
CREATE TABLE dbo.TonKho (
    MaCuaHang INT NOT NULL,
    MaSanPham INT NOT NULL,
    SoLuong INT NOT NULL CONSTRAINT DF_Inventory_SoLuong DEFAULT (0),
    NgayCapNhat DATETIME2(0) NOT NULL CONSTRAINT DF_Inventory_Updated DEFAULT SYSUTCDATETIME(),
    CONSTRAINT PK_TonKho PRIMARY KEY (MaCuaHang, MaSanPham),
    CONSTRAINT FK_Inventory_CuaHang FOREIGN KEY (MaCuaHang) REFERENCES dbo.CuaHang(MaCuaHang),
    CONSTRAINT FK_Inventory_SanPham FOREIGN KEY (MaSanPham) REFERENCES dbo.SanPham(MaSanPham),
    CONSTRAINT CK_Inventory_SoLuong CHECK (SoLuong >= 0)
);
GO
CREATE TABLE dbo.PhieuDieuChinhKho (
    MaPhieuDieuChinh INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_Adjustments PRIMARY KEY,
    SoPhieuDieuChinh VARCHAR(30) NOT NULL CONSTRAINT UQ_Adjustments_No UNIQUE,
    MaCuaHang INT NOT NULL,
    MaNhanVien INT NOT NULL, -- Nguoi lap phieu
    MaNhanVienDuyet INT NULL,
    LyDo NVARCHAR(300) NOT NULL,
    TrangThai VARCHAR(15) NOT NULL CONSTRAINT DF_Adjustments_TrangThai DEFAULT ('Draft'),
    NgayTao DATETIME2(0) NOT NULL CONSTRAINT DF_Adjustments_Created DEFAULT SYSUTCDATETIME(),
    NgayDuyet DATETIME2(0) NULL,
    CONSTRAINT FK_Adjustments_CuaHang FOREIGN KEY (MaCuaHang) REFERENCES dbo.CuaHang(MaCuaHang),
    CONSTRAINT FK_Adjustments_NhanVien FOREIGN KEY (MaNhanVien) REFERENCES dbo.NhanVien(MaNhanVien),
    CONSTRAINT FK_Adjustments_Approver FOREIGN KEY (MaNhanVienDuyet) REFERENCES dbo.NhanVien(MaNhanVien),
    CONSTRAINT CK_Adjustments_TrangThai CHECK (TrangThai IN ('Draft','Approved','Rejected'))
);
GO
CREATE TABLE dbo.ChiTietDieuChinhKho (
    MaChiTietDieuChinh INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_AdjustmentDetails PRIMARY KEY,
    MaPhieuDieuChinh INT NOT NULL,
    MaSanPham INT NOT NULL,
    SoLuongThayDoi INT NOT NULL,
    CONSTRAINT FK_AdjustmentDetails_Header FOREIGN KEY (MaPhieuDieuChinh) REFERENCES dbo.PhieuDieuChinhKho(MaPhieuDieuChinh),
    CONSTRAINT FK_AdjustmentDetails_Product FOREIGN KEY (MaSanPham) REFERENCES dbo.SanPham(MaSanPham),
    CONSTRAINT UQ_AdjustmentDetails_Product UNIQUE (MaPhieuDieuChinh, MaSanPham),
    CONSTRAINT CK_AdjustmentDetails_NonZero CHECK (SoLuongThayDoi <> 0)
);
GO
CREATE TABLE dbo.LichSuBienDongKho (
    MaBienDongKho BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT PK_LichSuBienDongKho PRIMARY KEY,
    MaCuaHang INT NOT NULL,
    MaSanPham INT NOT NULL,
    MaNhanVien INT NOT NULL,
    LoaiBienDong VARCHAR(15) NOT NULL,
    SoLuongThayDoi INT NOT NULL,
    TonSauBienDong INT NOT NULL,
    MaPhieuNhap INT NULL,
    MaDonHangBan INT NULL,
    MaPhieuDieuChinh INT NULL,
    ThoiDiemPhatSinh DATETIME2(0) NOT NULL CONSTRAINT DF_Movement_Occurred DEFAULT SYSUTCDATETIME(),
    CONSTRAINT FK_Movement_Store FOREIGN KEY (MaCuaHang) REFERENCES dbo.CuaHang(MaCuaHang),
    CONSTRAINT FK_Movement_Product FOREIGN KEY (MaSanPham) REFERENCES dbo.SanPham(MaSanPham),
    CONSTRAINT FK_Movement_Employee FOREIGN KEY (MaNhanVien) REFERENCES dbo.NhanVien(MaNhanVien),
    CONSTRAINT FK_Movement_Purchase FOREIGN KEY (MaPhieuNhap) REFERENCES dbo.PhieuNhapHang(MaPhieuNhap),
    CONSTRAINT FK_Movement_Sale FOREIGN KEY (MaDonHangBan) REFERENCES dbo.DonHangBan(MaDonHangBan),
    CONSTRAINT FK_Movement_Adjustment FOREIGN KEY (MaPhieuDieuChinh) REFERENCES dbo.PhieuDieuChinhKho(MaPhieuDieuChinh),
    CONSTRAINT CK_Movement_Balance CHECK (TonSauBienDong >= 0),
    CONSTRAINT CK_Movement_Source CHECK (
        (CASE WHEN MaPhieuNhap IS NOT NULL THEN 1 ELSE 0 END) +
        (CASE WHEN MaDonHangBan IS NOT NULL THEN 1 ELSE 0 END) +
        (CASE WHEN MaPhieuDieuChinh IS NOT NULL THEN 1 ELSE 0 END) = 1
    ),
    CONSTRAINT CK_Movement_Sign CHECK (
        (LoaiBienDong = 'PURCHASE_IN' AND SoLuongThayDoi > 0 AND MaPhieuNhap IS NOT NULL) OR
        (LoaiBienDong = 'SALE_OUT' AND SoLuongThayDoi < 0 AND MaDonHangBan IS NOT NULL) OR
        (LoaiBienDong = 'ADJUST_IN' AND SoLuongThayDoi > 0 AND MaPhieuDieuChinh IS NOT NULL) OR
        (LoaiBienDong = 'ADJUST_OUT' AND SoLuongThayDoi < 0 AND MaPhieuDieuChinh IS NOT NULL)
    )
);
GO
CREATE UNIQUE INDEX UX_Movement_Purchase ON dbo.LichSuBienDongKho(MaPhieuNhap, MaSanPham) WHERE MaPhieuNhap IS NOT NULL;
CREATE UNIQUE INDEX UX_Movement_Sale ON dbo.LichSuBienDongKho(MaDonHangBan, MaSanPham) WHERE MaDonHangBan IS NOT NULL;
CREATE UNIQUE INDEX UX_Movement_Adjustment ON dbo.LichSuBienDongKho(MaPhieuDieuChinh, MaSanPham) WHERE MaPhieuDieuChinh IS NOT NULL;
CREATE INDEX IX_Movement_StoreProductDate ON dbo.LichSuBienDongKho(MaCuaHang, MaSanPham, ThoiDiemPhatSinh);
CREATE INDEX IX_Purchase_StoreDate ON dbo.PhieuNhapHang(MaCuaHang, NgayTao);
CREATE INDEX IX_Sales_StoreDate ON dbo.DonHangBan(MaCuaHang, NgayTao);
GO

/* V. NGHIEP VU: XAC NHAN PHIEU NHAP (CHAY TRONG 1 TRANSACTION) */
CREATE OR ALTER PROCEDURE dbo.usp_XacNhanPhieuNhap
    @MaPhieuNhap INT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    SET TRANSACTION ISOLATION LEVEL SERIALIZABLE;
    BEGIN TRY
        BEGIN TRANSACTION;
        DECLARE @MaCuaHang INT, @MaNhanVien INT, @TrangThai VARCHAR(15), @Total DECIMAL(18,2);
        SELECT @MaCuaHang = MaCuaHang, @MaNhanVien = MaNhanVien, @TrangThai = TrangThai
        FROM dbo.PhieuNhapHang WITH (UPDLOCK, HOLDLOCK)
        WHERE MaPhieuNhap = @MaPhieuNhap;

        IF @MaCuaHang IS NULL THROW 51001, N'Khong tim thay phieu nhap.', 1;
        IF @TrangThai <> 'Draft' THROW 51002, N'Chi xac nhan duoc phieu nhap Draft.', 1;
        IF NOT EXISTS (SELECT 1 FROM dbo.ChiTietPhieuNhap WHERE MaPhieuNhap = @MaPhieuNhap)
            THROW 51003, N'Phieu nhap chua co san pham.', 1;
        SELECT @Total = SUM(ThanhTien) FROM dbo.ChiTietPhieuNhap WHERE MaPhieuNhap = @MaPhieuNhap;

        DECLARE @MaSanPham INT, @Qty INT, @Balance INT;
        DECLARE purchase_cursor CURSOR LOCAL FAST_FORWARD FOR
            SELECT MaSanPham, SoLuong FROM dbo.ChiTietPhieuNhap
            WHERE MaPhieuNhap = @MaPhieuNhap ORDER BY MaSanPham;
        OPEN purchase_cursor;
        FETCH NEXT FROM purchase_cursor INTO @MaSanPham, @Qty;
        WHILE @@FETCH_STATUS = 0
        BEGIN
            SET @Balance = NULL;
            SELECT @Balance = SoLuong FROM dbo.TonKho WITH (UPDLOCK, HOLDLOCK)
            WHERE MaCuaHang = @MaCuaHang AND MaSanPham = @MaSanPham;
            IF @Balance IS NULL
            BEGIN
                INSERT INTO dbo.TonKho(MaCuaHang, MaSanPham, SoLuong)
                VALUES (@MaCuaHang, @MaSanPham, @Qty);
                SET @Balance = @Qty;
            END
            ELSE
            BEGIN
                SET @Balance = @Balance + @Qty;
                UPDATE dbo.TonKho SET SoLuong = @Balance, NgayCapNhat = SYSUTCDATETIME()
                WHERE MaCuaHang = @MaCuaHang AND MaSanPham = @MaSanPham;
            END;
            INSERT INTO dbo.LichSuBienDongKho
                (MaCuaHang, MaSanPham, MaNhanVien, LoaiBienDong, SoLuongThayDoi, TonSauBienDong, MaPhieuNhap)
            VALUES (@MaCuaHang, @MaSanPham, @MaNhanVien, 'PURCHASE_IN', @Qty, @Balance, @MaPhieuNhap);
            FETCH NEXT FROM purchase_cursor INTO @MaSanPham, @Qty;
        END;
        CLOSE purchase_cursor;
        DEALLOCATE purchase_cursor;
        UPDATE dbo.PhieuNhapHang SET TrangThai = 'Confirmed', TongTien = @Total,
            NgayXacNhan = SYSUTCDATETIME() WHERE MaPhieuNhap = @MaPhieuNhap;
        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END;
GO

/* VI. NGHIEP VU: HOAN THANH DON BAN (KHONG CHO TON AM) */
CREATE OR ALTER PROCEDURE dbo.usp_HoanTatDonHangBan
    @MaDonHangBan INT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    SET TRANSACTION ISOLATION LEVEL SERIALIZABLE;
    BEGIN TRY
        BEGIN TRANSACTION;
        DECLARE @MaCuaHang INT, @MaNhanVien INT, @TrangThai VARCHAR(15), @Total DECIMAL(18,2);
        SELECT @MaCuaHang = MaCuaHang, @MaNhanVien = MaNhanVien, @TrangThai = TrangThai
        FROM dbo.DonHangBan WITH (UPDLOCK, HOLDLOCK)
        WHERE MaDonHangBan = @MaDonHangBan;
        IF @MaCuaHang IS NULL THROW 52001, N'Khong tim thay don hang.', 1;
        IF @TrangThai NOT IN ('Draft','Processing') THROW 52002, N'Don da hoan thanh hoac da huy.', 1;
        IF NOT EXISTS (SELECT 1 FROM dbo.ChiTietDonHangBan WHERE MaDonHangBan = @MaDonHangBan)
            THROW 52003, N'Don hang chua co san pham.', 1;
        SELECT @Total = SUM(ThanhTien) FROM dbo.ChiTietDonHangBan WHERE MaDonHangBan = @MaDonHangBan;

        DECLARE @MaSanPham INT, @Qty INT, @Balance INT;
        DECLARE sales_cursor CURSOR LOCAL FAST_FORWARD FOR
            SELECT MaSanPham, SoLuong FROM dbo.ChiTietDonHangBan
            WHERE MaDonHangBan = @MaDonHangBan ORDER BY MaSanPham;
        OPEN sales_cursor;
        FETCH NEXT FROM sales_cursor INTO @MaSanPham, @Qty;
        WHILE @@FETCH_STATUS = 0
        BEGIN
            SET @Balance = NULL;
            SELECT @Balance = SoLuong FROM dbo.TonKho WITH (UPDLOCK, HOLDLOCK)
            WHERE MaCuaHang = @MaCuaHang AND MaSanPham = @MaSanPham;
            IF @Balance IS NULL OR @Balance < @Qty
                THROW 52004, N'So luong ton kho khong du de hoan thanh don hang.', 1;
            SET @Balance = @Balance - @Qty;
            UPDATE dbo.TonKho SET SoLuong = @Balance, NgayCapNhat = SYSUTCDATETIME()
            WHERE MaCuaHang = @MaCuaHang AND MaSanPham = @MaSanPham;
            INSERT INTO dbo.LichSuBienDongKho
                (MaCuaHang, MaSanPham, MaNhanVien, LoaiBienDong, SoLuongThayDoi, TonSauBienDong, MaDonHangBan)
            VALUES (@MaCuaHang, @MaSanPham, @MaNhanVien, 'SALE_OUT', -@Qty, @Balance, @MaDonHangBan);
            FETCH NEXT FROM sales_cursor INTO @MaSanPham, @Qty;
        END;
        CLOSE sales_cursor;
        DEALLOCATE sales_cursor;
        UPDATE dbo.DonHangBan SET TrangThai = 'Completed', TongTien = @Total,
            NgayHoanTat = SYSUTCDATETIME() WHERE MaDonHangBan = @MaDonHangBan;
        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END;
GO

/* VII. NGHIEP VU: DUYET DIEU CHINH TON KHO (TUY CHON CHO GIAI DOAN SAU) */
CREATE OR ALTER PROCEDURE dbo.usp_DuyetDieuChinhKho
    @MaPhieuDieuChinh INT,
    @MaNhanVienDuyet INT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    SET TRANSACTION ISOLATION LEVEL SERIALIZABLE;
    BEGIN TRY
        BEGIN TRANSACTION;
        DECLARE @MaCuaHang INT, @TrangThai VARCHAR(15);
        SELECT @MaCuaHang = MaCuaHang, @TrangThai = TrangThai FROM dbo.PhieuDieuChinhKho WITH (UPDLOCK, HOLDLOCK)
        WHERE MaPhieuDieuChinh = @MaPhieuDieuChinh;
        IF @MaCuaHang IS NULL THROW 53001, N'Khong tim thay phieu dieu chinh.', 1;
        IF @TrangThai <> 'Draft' THROW 53002, N'Phieu dieu chinh khong o trang thai Draft.', 1;
        IF NOT EXISTS(SELECT 1 FROM dbo.NhanVien WHERE MaNhanVien = @MaNhanVienDuyet AND DangHoatDong = 1)
            THROW 53003, N'Nhan vien phe duyet khong hop le.', 1;
        IF NOT EXISTS(SELECT 1 FROM dbo.ChiTietDieuChinhKho WHERE MaPhieuDieuChinh = @MaPhieuDieuChinh)
            THROW 53004, N'Phieu dieu chinh chua co dong chi tiet.', 1;

        DECLARE @MaSanPham INT, @Delta INT, @Balance INT;
        DECLARE adjustment_cursor CURSOR LOCAL FAST_FORWARD FOR
            SELECT MaSanPham, SoLuongThayDoi FROM dbo.ChiTietDieuChinhKho
            WHERE MaPhieuDieuChinh = @MaPhieuDieuChinh ORDER BY MaSanPham;
        OPEN adjustment_cursor;
        FETCH NEXT FROM adjustment_cursor INTO @MaSanPham, @Delta;
        WHILE @@FETCH_STATUS = 0
        BEGIN
            SET @Balance = NULL;
            SELECT @Balance = SoLuong FROM dbo.TonKho WITH (UPDLOCK, HOLDLOCK)
            WHERE MaCuaHang = @MaCuaHang AND MaSanPham = @MaSanPham;
            IF @Balance IS NULL
            BEGIN
                IF @Delta < 0 THROW 53005, N'Khong du ton kho de dieu chinh giam.', 1;
                INSERT INTO dbo.TonKho(MaCuaHang, MaSanPham, SoLuong) VALUES (@MaCuaHang, @MaSanPham, @Delta);
                SET @Balance = @Delta;
            END
            ELSE
            BEGIN
                IF @Balance + @Delta < 0 THROW 53005, N'Khong du ton kho de dieu chinh giam.', 1;
                SET @Balance = @Balance + @Delta;
                UPDATE dbo.TonKho SET SoLuong = @Balance, NgayCapNhat = SYSUTCDATETIME()
                WHERE MaCuaHang = @MaCuaHang AND MaSanPham = @MaSanPham;
            END;
            INSERT INTO dbo.LichSuBienDongKho
                (MaCuaHang, MaSanPham, MaNhanVien, LoaiBienDong, SoLuongThayDoi, TonSauBienDong, MaPhieuDieuChinh)
            VALUES (@MaCuaHang, @MaSanPham, @MaNhanVienDuyet,
                    CASE WHEN @Delta > 0 THEN 'ADJUST_IN' ELSE 'ADJUST_OUT' END,
                    @Delta, @Balance, @MaPhieuDieuChinh);
            FETCH NEXT FROM adjustment_cursor INTO @MaSanPham, @Delta;
        END;
        CLOSE adjustment_cursor;
        DEALLOCATE adjustment_cursor;
        UPDATE dbo.PhieuDieuChinhKho SET TrangThai='Approved', MaNhanVienDuyet=@MaNhanVienDuyet,
            NgayDuyet=SYSUTCDATETIME() WHERE MaPhieuDieuChinh=@MaPhieuDieuChinh;
        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END;
GO

/* VIII. VIEW PHUC VU KIEM TRA VA BI (DU LIEU NGHIEP VU) */
CREATE OR ALTER VIEW dbo.vw_ChiTietBanHangHoanTat
AS
    SELECT so.MaDonHangBan, so.SoDonHang, so.NgayHoanTat, so.MaCuaHang, so.MaKhachHang,
           so.MaNhanVien, sd.MaSanPham, sd.SoLuong, sd.DonGiaBan, sd.TienGiamGia, sd.ThanhTien
    FROM dbo.DonHangBan AS so
    INNER JOIN dbo.ChiTietDonHangBan AS sd ON sd.MaDonHangBan = so.MaDonHangBan
    WHERE so.TrangThai = 'Completed';
GO
CREATE OR ALTER VIEW dbo.vw_TrangThaiTonKho
AS
    SELECT s.MaCuaHang, s.TenCuaHang, p.MaSanPham, p.MaHangHoa, p.TenSanPham, p.NguongNhapLai,
           COALESCE(i.SoLuong, 0) AS SoLuong,
           CASE WHEN COALESCE(i.SoLuong,0) <= p.NguongNhapLai THEN 1 ELSE 0 END AS CanhBaoTonThap
    FROM dbo.CuaHang AS s CROSS JOIN dbo.SanPham AS p
    LEFT JOIN dbo.TonKho AS i ON i.MaCuaHang = s.MaCuaHang AND i.MaSanPham = p.MaSanPham
    WHERE s.DangHoatDong = 1 AND p.DangHoatDong = 1;
GO
CREATE OR ALTER TRIGGER dbo.trg_ChiTietBan_SanPhamSanSang ON dbo.ChiTietDonHangBan
AFTER INSERT, UPDATE AS
BEGIN
 SET NOCOUNT ON;
 IF EXISTS(SELECT 1 FROM inserted i JOIN dbo.SanPham p WITH(UPDLOCK,HOLDLOCK) ON p.MaSanPham=i.MaSanPham
   WHERE p.GiaBan IS NULL OR NULLIF(LTRIM(RTRIM(p.DonViTinh)),N'') IS NULL OR p.DangHoatDong=0)
 THROW 54810,N'Sản phẩm chưa đủ giá bán/đơn vị hoặc đã ngừng hoạt động.',1;
END;
GO
CREATE OR ALTER TRIGGER dbo.trg_HoanTatBan_SanPhamSanSang ON dbo.DonHangBan
AFTER INSERT, UPDATE AS
BEGIN
 SET NOCOUNT ON;
 IF EXISTS(SELECT 1 FROM inserted i JOIN dbo.ChiTietDonHangBan d ON d.MaDonHangBan=i.MaDonHangBan
   JOIN dbo.SanPham p WITH(UPDLOCK,HOLDLOCK) ON p.MaSanPham=d.MaSanPham
   WHERE i.TrangThai='Completed' AND (p.GiaBan IS NULL OR NULLIF(LTRIM(RTRIM(p.DonViTinh)),N'') IS NULL OR p.DangHoatDong=0))
 THROW 54811,N'Không thể hoàn tất bán sản phẩm chưa đủ giá/đơn vị hoặc ngừng hoạt động.',1;
END;
GO
PRINT N'Da tao schema goc tieng Viet; cac migration hien hanh se hoan thien database.';
GO

GO
-- ===== 001_PhienDangNhap.sql (consolidated) =====
-- DE XUAT: chi chay sau khi duoc duyet. Khong tao DB, khong seed.
-- Chay ca file trong mot batch, tren QuanLyBanHangBI da duoc khoi tao.
SET XACT_ABORT ON;
IF DB_NAME() <> N'QuanLyBanHangBI' THROW 54001, N'Sai database dich.', 1;
IF OBJECT_ID(N'dbo.TaiKhoan', N'U') IS NULL THROW 54002, N'Chua co schema tieng Viet.', 1;
IF OBJECT_ID(N'dbo.PhienDangNhap', N'U') IS NOT NULL OR OBJECT_ID(N'dbo.GioiHanDangNhap', N'U') IS NOT NULL
    THROW 54003, N'Bang auth da ton tai; dung de kiem tra, khong chay de.', 1;
BEGIN TRY
 BEGIN TRANSACTION;
 CREATE TABLE dbo.PhienDangNhap (
    MaBam CHAR(64) NOT NULL CONSTRAINT PK_PhienDangNhap PRIMARY KEY,
    MaTaiKhoan INT NOT NULL,
    MatKhauBamLucTao NVARCHAR(255) NOT NULL,
    HetHanLuc DATETIME2(0) NOT NULL,
    CONSTRAINT FK_PhienDangNhap_TaiKhoan FOREIGN KEY(MaTaiKhoan) REFERENCES dbo.TaiKhoan(MaTaiKhoan)
 );
 CREATE INDEX IX_PhienDangNhap_HetHan ON dbo.PhienDangNhap(HetHanLuc);
 CREATE TABLE dbo.GioiHanDangNhap (
    KhoaBam CHAR(64) NOT NULL CONSTRAINT PK_GioiHanDangNhap PRIMARY KEY,
    SoLan INT NOT NULL CONSTRAINT CK_GioiHanDangNhap_SoLan CHECK(SoLan BETWEEN 1 AND 10),
    HetHanLuc DATETIME2(0) NOT NULL
 );
 CREATE INDEX IX_GioiHanDangNhap_HetHan ON dbo.GioiHanDangNhap(HetHanLuc);
 COMMIT;
END TRY
BEGIN CATCH
 IF @@TRANCOUNT > 0 ROLLBACK;
 THROW;
END CATCH;
-- DBA cap SELECT/INSERT/DELETE tren PhienDangNhap; SELECT/INSERT/UPDATE tren
-- GioiHanDangNhap; SELECT tren TaiKhoan/NhanVien/VaiTro/CuaHang cho salesbi_runtime.
-- Khong cap db_owner/sysadmin. Don dep phien/counter het han bang job DBA duyet rieng.

GO
-- ===== 002_CapQuyenAuth.sql (consolidated) =====
-- DE XUAT, CHUA THUC THI. DBA chay tren dich sau migration 001 duoc duyet.
SET XACT_ABORT ON;
IF DB_NAME() <> N'QuanLyBanHangBI' THROW 54201, N'Sai database dich.', 1;
IF OBJECT_ID(N'dbo.PhienDangNhap',N'U') IS NULL OR OBJECT_ID(N'dbo.GioiHanDangNhap',N'U') IS NULL
    THROW 54202, N'Chua co bang auth.', 1;
BEGIN TRY
 BEGIN TRANSACTION;
 IF USER_ID(N'salesbi_runtime') IS NULL CREATE USER [salesbi_runtime] FOR LOGIN [salesbi_runtime];
 GRANT SELECT ON OBJECT::dbo.TaiKhoan TO [salesbi_runtime];
 GRANT SELECT ON OBJECT::dbo.NhanVien TO [salesbi_runtime];
 GRANT SELECT ON OBJECT::dbo.VaiTro TO [salesbi_runtime];
 GRANT SELECT ON OBJECT::dbo.CuaHang TO [salesbi_runtime];
 GRANT SELECT, INSERT, DELETE ON OBJECT::dbo.PhienDangNhap TO [salesbi_runtime];
 GRANT SELECT, INSERT, UPDATE ON OBJECT::dbo.GioiHanDangNhap TO [salesbi_runtime];
 COMMIT;
END TRY
BEGIN CATCH
 IF @@TRANCOUNT>0 ROLLBACK;
 THROW;
END CATCH;
-- Khong cap quyen provisioning hay vai tro DB rong.
-- DBA van phai kiem tra SID user/login va quyen ke thua neu user da ton tai.

GO
-- ===== 003_DangKyEmail.sql (consolidated) =====
-- DE XUAT CHUA CHAY. Chi thuc thi sau khi nguoi dung duyet.
SET XACT_ABORT ON;
IF DB_NAME()<>N'QuanLyBanHangBI' THROW 54301,N'Sai database.',1;
IF OBJECT_ID(N'dbo.PhienDangNhap',N'U') IS NULL THROW 54302,N'Can migration 001 truoc.',1;
IF COL_LENGTH(N'dbo.NhanVien',N'EmailDangKy') IS NOT NULL OR OBJECT_ID(N'dbo.TokenEmail',N'U') IS NOT NULL
 THROW 54303,N'Migration da ton tai mot phan/toan bo. Dung de kiem tra.',1;
BEGIN TRY
 BEGIN TRANSACTION;
 ALTER TABLE dbo.NhanVien ADD EmailDangKy VARCHAR(254) NULL, MaVaiTroDangKy INT NULL;
 EXEC(N'ALTER TABLE dbo.NhanVien ADD CONSTRAINT FK_NhanVien_VaiTroDangKy FOREIGN KEY(MaVaiTroDangKy) REFERENCES dbo.VaiTro(MaVaiTro)');
 EXEC(N'CREATE UNIQUE INDEX UX_NhanVien_EmailDangKy ON dbo.NhanVien(EmailDangKy) WHERE EmailDangKy IS NOT NULL');
 ALTER TABLE dbo.TaiKhoan ADD EmailDangNhap VARCHAR(254) NULL, EmailXacNhanLuc DATETIME2(0) NULL;
 EXEC(N'CREATE UNIQUE INDEX UX_TaiKhoan_EmailDangNhap ON dbo.TaiKhoan(EmailDangNhap) WHERE EmailDangNhap IS NOT NULL');
 CREATE TABLE dbo.TokenEmail (
  MaBam CHAR(64) NOT NULL CONSTRAINT PK_TokenEmail PRIMARY KEY,
  MaNhanVien INT NOT NULL CONSTRAINT FK_TokenEmail_NhanVien REFERENCES dbo.NhanVien(MaNhanVien),
  MaTaiKhoan INT NULL CONSTRAINT FK_TokenEmail_TaiKhoan REFERENCES dbo.TaiKhoan(MaTaiKhoan),
  Email VARCHAR(254) NOT NULL,
  MucDich VARCHAR(10) NOT NULL CONSTRAINT CK_TokenEmail_MucDich CHECK(MucDich IN ('Verify','Reset')),
  MatKhauBamDuKien NVARCHAR(255) NULL,
  MatKhauBamLucYeuCau NVARCHAR(255) NULL,
  HetHanLuc DATETIME2(0) NOT NULL,
  DaSuDungLuc DATETIME2(0) NULL,
  TrangThaiGui VARCHAR(10) NOT NULL CONSTRAINT CK_TokenEmail_Gui CHECK(TrangThaiGui IN ('Pending','Sent','Failed')),
  CONSTRAINT CK_TokenEmail_DuLieu CHECK (
   (MucDich='Verify' AND MaTaiKhoan IS NULL AND MatKhauBamDuKien IS NOT NULL AND MatKhauBamLucYeuCau IS NULL) OR
   (MucDich='Reset' AND MaTaiKhoan IS NOT NULL AND MatKhauBamDuKien IS NULL AND MatKhauBamLucYeuCau IS NOT NULL))
 );
 CREATE INDEX IX_TokenEmail_NhanVien ON dbo.TokenEmail(MaNhanVien,MucDich,TrangThaiGui,HetHanLuc);
 COMMIT;
END TRY
BEGIN CATCH
 IF @@TRANCOUNT>0 ROLLBACK;
 THROW;
END CATCH;
-- Khong backfill/seed email, vai tro hoac tai khoan. DBA duyet cap quyen rieng.

GO
-- ===== 004_CapQuyenEmail.sql (consolidated) =====
-- DE XUAT CHUA CHAY. DBA duyet sau migration 003.
SET XACT_ABORT ON;
IF DB_NAME()<>N'QuanLyBanHangBI' THROW 54401,N'Sai database.',1;
IF OBJECT_ID(N'dbo.TokenEmail',N'U') IS NULL THROW 54402,N'Can migration 003.',1;
IF USER_ID(N'salesbi_runtime') IS NULL THROW 54403,N'Chua co user ung dung.',1;
BEGIN TRY
 BEGIN TRANSACTION;
 GRANT SELECT,INSERT,UPDATE ON OBJECT::dbo.TokenEmail TO [salesbi_runtime];
 GRANT INSERT ON OBJECT::dbo.TaiKhoan TO [salesbi_runtime];
 GRANT UPDATE ON OBJECT::dbo.TaiKhoan(MatKhauBam) TO [salesbi_runtime];
 COMMIT;
END TRY
BEGIN CATCH
 IF @@TRANCOUNT>0 ROLLBACK;
 THROW;
END CATCH;
-- Khong cap UPDATE email/vai tro/cua hang nhan su cho API dang ky cong khai.
-- Phan cong nhan su phai qua quy trinh quan tri duoc duyet rieng.

GO
-- ===== 005_AdminCapTaiKhoan.sql (consolidated) =====
-- DE XUAT CHUA CHAY. Can 001-004, backup va duyet truoc khi thuc thi.
SET XACT_ABORT ON;
IF DB_NAME()<>N'QuanLyBanHangBI' THROW 54501,N'Sai database.',1;
IF OBJECT_ID(N'dbo.TokenEmail',N'U') IS NULL THROW 54502,N'Can migration email truoc.',1;
IF OBJECT_ID(N'dbo.AdminThuongTruc',N'U') IS NOT NULL OR COL_LENGTH(N'dbo.TaiKhoan',N'DoAdminCap') IS NOT NULL
 THROW 54503,N'Migration da ton tai mot phan/toan bo. Dung de kiem tra.',1;
BEGIN TRY
 BEGIN TRANSACTION;
 ALTER TABLE dbo.TaiKhoan ADD DoAdminCap BIT NOT NULL CONSTRAINT DF_TaiKhoan_DoAdminCap DEFAULT(0);
 CREATE TABLE dbo.AdminThuongTruc (
   Khoa TINYINT NOT NULL CONSTRAINT PK_AdminThuongTruc PRIMARY KEY CONSTRAINT CK_AdminThuongTruc_MotDong CHECK(Khoa=1),
   MaTaiKhoan INT NOT NULL CONSTRAINT UQ_AdminThuongTruc_TaiKhoan UNIQUE
     CONSTRAINT FK_AdminThuongTruc_TaiKhoan REFERENCES dbo.TaiKhoan(MaTaiKhoan)
 );
 EXEC(N'CREATE OR ALTER TRIGGER dbo.trg_BaoVeAdminThuongTruc ON dbo.AdminThuongTruc AFTER INSERT,UPDATE,DELETE AS
 BEGIN
 SET NOCOUNT ON;
 IF EXISTS(SELECT 1 FROM deleted) THROW 54510,N''Khong duoc xoa hoac thay the Admin thuong truc.'',1;
 IF EXISTS(SELECT 1 FROM inserted i WHERE NOT EXISTS(
   SELECT 1 FROM dbo.TaiKhoan t JOIN dbo.NhanVien n ON n.MaNhanVien=t.MaNhanVien
   JOIN dbo.VaiTro v ON v.MaVaiTro=t.MaVaiTro WHERE t.MaTaiKhoan=i.MaTaiKhoan
   AND t.DangHoatDong=1 AND n.DangHoatDong=1 AND v.KyHieuVaiTro=''Admin''
   AND t.DoAdminCap=1 AND t.EmailDangNhap IS NOT NULL))
 THROW 54511,N''Admin thuong truc phai hoat dong, co email va vai tro Admin.'',1;
 END');
 EXEC(N'CREATE OR ALTER TRIGGER dbo.trg_BaoVeTaiKhoanAdmin ON dbo.TaiKhoan AFTER UPDATE,DELETE AS
 BEGIN
 SET NOCOUNT ON;
 IF EXISTS(SELECT 1 FROM deleted d JOIN dbo.AdminThuongTruc a ON a.MaTaiKhoan=d.MaTaiKhoan
   LEFT JOIN inserted i ON i.MaTaiKhoan=d.MaTaiKhoan
   WHERE i.MaTaiKhoan IS NULL OR i.DangHoatDong<>1 OR i.MaVaiTro<>d.MaVaiTro
     OR i.MaNhanVien<>d.MaNhanVien OR i.DoAdminCap<>1
     OR ISNULL(i.EmailDangNhap,'''')<>ISNULL(d.EmailDangNhap,''''))
 THROW 54512,N''Khong duoc xoa, khoa, ha quyen hoac thay danh tinh Admin thuong truc.'',1;
 END');
 EXEC(N'CREATE OR ALTER TRIGGER dbo.trg_BaoVeNhanVienAdmin ON dbo.NhanVien AFTER UPDATE,DELETE AS
 BEGIN
 SET NOCOUNT ON;
 IF EXISTS(SELECT 1 FROM dbo.AdminThuongTruc a JOIN dbo.TaiKhoan t ON t.MaTaiKhoan=a.MaTaiKhoan
   LEFT JOIN dbo.NhanVien n ON n.MaNhanVien=t.MaNhanVien WHERE n.MaNhanVien IS NULL OR n.DangHoatDong<>1)
 THROW 54513,N''Khong duoc vo hieu hoa ho so nhan vien cua Admin thuong truc.'',1;
 END');
 EXEC(N'CREATE OR ALTER TRIGGER dbo.trg_BaoVeVaiTroAdmin ON dbo.VaiTro AFTER UPDATE,DELETE AS
 BEGIN
 SET NOCOUNT ON;
 IF EXISTS(SELECT 1 FROM dbo.AdminThuongTruc a JOIN dbo.TaiKhoan t ON t.MaTaiKhoan=a.MaTaiKhoan
   LEFT JOIN dbo.VaiTro v ON v.MaVaiTro=t.MaVaiTro WHERE v.MaVaiTro IS NULL OR v.KyHieuVaiTro<>''Admin'')
 THROW 54514,N''Khong duoc thay doi ma vai tro Admin thuong truc.'',1;
 END');
 -- Neu da co tai khoan, chi tu chon khi co dung 1 Admin hop le voi email.
 -- Neu nhieu/khong co Admin, dung va chuan bi chon danh tinh cu the truoc khi chay.
 IF EXISTS(SELECT 1 FROM dbo.TaiKhoan)
 BEGIN
   DECLARE @admin INT, @count INT;
   SELECT @count=COUNT(*),@admin=MIN(t.MaTaiKhoan) FROM dbo.TaiKhoan t
   JOIN dbo.VaiTro v ON v.MaVaiTro=t.MaVaiTro JOIN dbo.NhanVien n ON n.MaNhanVien=t.MaNhanVien
   WHERE v.KyHieuVaiTro='Admin' AND t.DangHoatDong=1 AND n.DangHoatDong=1 AND t.EmailDangNhap IS NOT NULL;
   IF @count<>1 THROW 54515,N'Can xac dinh 1 Admin hoat dong co email truoc khi ap dung.',1;
   EXEC sp_executesql N'UPDATE dbo.TaiKhoan SET DoAdminCap=1 WHERE MaTaiKhoan=@id',N'@id INT',@id=@admin;
   INSERT dbo.AdminThuongTruc(Khoa,MaTaiKhoan) VALUES(1,@admin);
 END;
 -- DB rong: bootstrap-admin tao tai khoan va dong bao ve trong cung transaction.
 -- API chi hoat dong sau khi co dong AdminThuongTruc.
 GRANT SELECT ON OBJECT::dbo.AdminThuongTruc TO [salesbi_runtime];
 GRANT UPDATE ON OBJECT::dbo.TaiKhoan(MaVaiTro,DangHoatDong) TO [salesbi_runtime];
 DENY DELETE ON OBJECT::dbo.TaiKhoan TO [salesbi_runtime];
 DENY INSERT,UPDATE,DELETE ON OBJECT::dbo.AdminThuongTruc TO [salesbi_runtime];
 COMMIT;
END TRY
BEGIN CATCH
 IF @@TRANCOUNT>0 ROLLBACK;
 THROW;
END CATCH;
-- Khong tao tai khoan/mat khau mac dinh. Khong cap quyen tat trigger/ALTER/schema cho app.

GO
-- ===== 006_PhanCongChiNhanh.sql (consolidated) =====
-- DE XUAT CHUA CHAY. Admin chon chi nhanh trong module Phan quyen.
IF DB_NAME()<>N'QuanLyBanHangBI' THROW 54601,N'Sai database.',1;
IF OBJECT_ID(N'dbo.AdminThuongTruc',N'U') IS NULL THROW 54602,N'Can migration 005.',1;
IF USER_ID(N'salesbi_runtime') IS NULL THROW 54603,N'Chua co user ung dung.',1;
GRANT UPDATE ON OBJECT::dbo.NhanVien(MaCuaHang) TO [salesbi_runtime];
-- API van chan thao tac cua nhan vien/quan ly va thay doi Admin thuong truc.

GO
-- ===== 007_TaoNhanSuCungTaiKhoan.sql (consolidated) =====
-- DE XUAT CHUA CHAY. Admin nhap ho ten truc tiep, tao ho so + tai khoan atomic.
SET XACT_ABORT ON;
IF DB_NAME()<>N'QuanLyBanHangBI' THROW 54701,N'Sai database.',1;
IF OBJECT_ID(N'dbo.AdminThuongTruc',N'U') IS NULL THROW 54702,N'Can migration 005 truoc.',1;
IF USER_ID(N'salesbi_runtime') IS NULL THROW 54703,N'Chua co user ung dung.',1;
BEGIN TRY
 BEGIN TRANSACTION;
 IF NOT EXISTS(SELECT 1 FROM dbo.VaiTro WITH(UPDLOCK,HOLDLOCK) WHERE KyHieuVaiTro='Staff')
   INSERT dbo.VaiTro(KyHieuVaiTro,TenVaiTro) VALUES('Staff',N'Nhân viên cửa hàng');
 IF NOT EXISTS(SELECT 1 FROM dbo.VaiTro WITH(UPDLOCK,HOLDLOCK) WHERE KyHieuVaiTro='StoreManager')
   INSERT dbo.VaiTro(KyHieuVaiTro,TenVaiTro) VALUES('StoreManager',N'Quản lý cửa hàng');
 GRANT INSERT ON OBJECT::dbo.NhanVien TO [salesbi_runtime];
 GRANT INSERT ON OBJECT::dbo.CuaHang TO [salesbi_runtime];
 COMMIT;
END TRY
BEGIN CATCH
 IF @@TRANCOUNT>0 ROLLBACK;
 THROW;
END CATCH;
-- Chi tao 2 vai tro he thong. Khong tao nhan vien/chi nhanh/san pham/giao dich mau.

GO
-- ===== 008_DanhMucSanPhamExcel.sql (consolidated) =====
-- Applied only with the approved Excel import. Preserve existing records and prices.
IF DB_NAME()<>N'QuanLyBanHangBI' THROW 54801,N'Sai database.',1;
IF COL_LENGTH('dbo.NhomSanPham','NhomChinh') IS NULL
 ALTER TABLE dbo.NhomSanPham ADD NhomChinh NVARCHAR(100) NOT NULL CONSTRAINT DF_NhomSanPham_NhomChinh DEFAULT N'Khác';
ALTER TABLE dbo.SanPham ALTER COLUMN GiaBan DECIMAL(18,2) NULL;
ALTER TABLE dbo.SanPham ALTER COLUMN DonViTinh NVARCHAR(30) NULL;
IF COL_LENGTH('dbo.SanPham','MaThamChieuNguon') IS NULL
BEGIN
 ALTER TABLE dbo.SanPham ADD MaThamChieuNguon VARCHAR(40) NULL,
   ThuongHieu NVARCHAR(100) NULL, DungTich NVARCHAR(100) NULL,
   QuyCach NVARCHAR(150) NULL, NguonThamKhao NVARCHAR(1000) NULL, GhiChu NVARCHAR(1000) NULL;
 EXEC(N'CREATE UNIQUE INDEX UX_SanPham_MaThamChieuNguon ON dbo.SanPham(MaThamChieuNguon) WHERE MaThamChieuNguon IS NOT NULL;');
END;
GRANT SELECT,INSERT,UPDATE,DELETE ON OBJECT::dbo.NhomSanPham TO salesbi_runtime;
GO
CREATE OR ALTER TRIGGER dbo.trg_ChiTietBan_SanPhamSanSang ON dbo.ChiTietDonHangBan
AFTER INSERT, UPDATE AS
BEGIN
 SET NOCOUNT ON;
 IF EXISTS(SELECT 1 FROM inserted i JOIN dbo.SanPham p WITH(UPDLOCK,HOLDLOCK) ON p.MaSanPham=i.MaSanPham
   WHERE p.GiaBan IS NULL OR NULLIF(LTRIM(RTRIM(p.DonViTinh)),N'') IS NULL OR p.DangHoatDong=0)
 THROW 54810,N'Sản phẩm chưa đủ giá bán/đơn vị hoặc đã ngừng hoạt động.',1;
END;
GO
CREATE OR ALTER TRIGGER dbo.trg_HoanTatBan_SanPhamSanSang ON dbo.DonHangBan
AFTER INSERT, UPDATE AS
BEGIN
 SET NOCOUNT ON;
 IF EXISTS(SELECT 1 FROM inserted i JOIN dbo.ChiTietDonHangBan d ON d.MaDonHangBan=i.MaDonHangBan
   JOIN dbo.SanPham p WITH(UPDLOCK,HOLDLOCK) ON p.MaSanPham=d.MaSanPham
   WHERE i.TrangThai='Completed' AND (p.GiaBan IS NULL OR NULLIF(LTRIM(RTRIM(p.DonViTinh)),N'') IS NULL OR p.DangHoatDong=0))
 THROW 54811,N'Không thể hoàn tất bán sản phẩm chưa đủ giá/đơn vị hoặc ngừng hoạt động.',1;
END;

GO
-- ===== 010_CapQuyenKhachHang.sql (consolidated) =====
-- Approved by user for the customer module. Permissions only; no DDL or customer data.
SET XACT_ABORT ON;
IF DB_NAME()<>N'QuanLyBanHangBI' THROW 55001,N'Sai database.',1;
IF USER_ID(N'salesbi_runtime') IS NULL THROW 55002,N'Chưa có tài khoản ứng dụng.',1;
BEGIN TRY
 BEGIN TRANSACTION;
 GRANT SELECT,INSERT,UPDATE ON OBJECT::dbo.KhachHang TO salesbi_runtime;
 GRANT SELECT ON OBJECT::dbo.DonHangBan TO salesbi_runtime;
 GRANT SELECT ON OBJECT::dbo.CuaHang TO salesbi_runtime;
 GRANT SELECT ON OBJECT::dbo.NhanVien TO salesbi_runtime;
 COMMIT;
END TRY
BEGIN CATCH
 IF @@TRANCOUNT>0 ROLLBACK;
 THROW;
END CATCH;

GO
-- ===== 011_CapQuyenBanHang.sql (consolidated) =====
-- User-approved permission extension only. No DDL, procedure rewrite or sample sales.
SET XACT_ABORT ON;
IF DB_NAME()<>N'QuanLyBanHangBI' THROW 55101,N'Sai database.',1;
IF USER_ID(N'salesbi_runtime') IS NULL THROW 55102,N'Chưa có user ứng dụng.',1;
BEGIN TRY
 BEGIN TRANSACTION;
 GRANT SELECT,INSERT,UPDATE ON OBJECT::dbo.DonHangBan TO salesbi_runtime;
 GRANT SELECT,INSERT,DELETE ON OBJECT::dbo.ChiTietDonHangBan TO salesbi_runtime;
 GRANT SELECT ON OBJECT::dbo.TonKho TO salesbi_runtime;
 GRANT EXECUTE ON OBJECT::dbo.usp_HoanTatDonHangBan TO salesbi_runtime;
 COMMIT;
END TRY
BEGIN CATCH
 IF @@TRANCOUNT>0 ROLLBACK;
 THROW;
END CATCH;

GO
-- ===== 012_VaiTroAdmin.sql (consolidated) =====
-- System role required by the user's request to provision Admin accounts.
-- No schema/permission change, no account or employee is created here.
SET XACT_ABORT ON;
IF DB_NAME()<>N'QuanLyBanHangBI' THROW 55301,N'Sai database.',1;
BEGIN TRY
 BEGIN TRANSACTION;
 IF NOT EXISTS(SELECT 1 FROM dbo.VaiTro WITH(UPDLOCK,HOLDLOCK) WHERE KyHieuVaiTro='Admin')
   INSERT dbo.VaiTro(KyHieuVaiTro,TenVaiTro) VALUES('Admin',N'Quản trị viên');
 COMMIT;
 SELECT MaVaiTro AS id,KyHieuVaiTro AS role FROM dbo.VaiTro WHERE KyHieuVaiTro='Admin';
END TRY
BEGIN CATCH
 IF @@TRANCOUNT>0 ROLLBACK;
 THROW;
END CATCH;

GO
-- ===== 013_KhoTongVaTonLo.sql (supplierless schema) =====
-- Prepared migration. Execute through the reviewed runner in one transaction with 014.
-- Existing warehouse transactions need a separately approved conversion mapping.
IF DB_NAME() <> N'QuanLyBanHangBI' AND DB_NAME() NOT LIKE N'SalesBI_WarehouseTest[_]%'
 THROW 55001,N'Sai database dich.',1;
IF @@TRANCOUNT=0 THROW 55002,N'Can transaction bao ngoai cho ca goi 013/014.',1;
IF OBJECT_ID(N'dbo.Kho') IS NOT NULL THROW 55003,N'Migration kho da ton tai.',1;
IF EXISTS(SELECT 1 FROM dbo.TonKho WITH(TABLOCKX,HOLDLOCK)) OR EXISTS(SELECT 1 FROM dbo.PhieuNhapHang WITH(TABLOCKX,HOLDLOCK))
 OR EXISTS(SELECT 1 FROM dbo.PhieuDieuChinhKho WITH(TABLOCKX,HOLDLOCK)) OR EXISTS(SELECT 1 FROM dbo.LichSuBienDongKho WITH(TABLOCKX,HOLDLOCK))
 THROW 55004,N'Co du lieu kho can doi soat va phe duyet chuyen doi truoc.',1;

CREATE TABLE dbo.Kho (
 MaKho INT IDENTITY PRIMARY KEY,
 KyHieuKho VARCHAR(20) NOT NULL UNIQUE,
 TenKho NVARCHAR(150) NOT NULL,
 LoaiKho VARCHAR(10) NOT NULL,
 MaCuaHang INT NULL REFERENCES dbo.CuaHang(MaCuaHang),
 DiaChi NVARCHAR(255) NULL,
 DangHoatDong BIT NOT NULL DEFAULT 1,
 CONSTRAINT CK_Kho_Loai CHECK((LoaiKho='Central' AND MaCuaHang IS NULL) OR (LoaiKho='Branch' AND MaCuaHang IS NOT NULL))
);
CREATE UNIQUE INDEX UX_Kho_Central ON dbo.Kho(LoaiKho) WHERE LoaiKho='Central';
CREATE UNIQUE INDEX UX_Kho_ChiNhanh ON dbo.Kho(MaCuaHang) WHERE MaCuaHang IS NOT NULL;
INSERT dbo.Kho(KyHieuKho,TenKho,LoaiKho) VALUES('KT01',N'Kho tổng','Central');
INSERT dbo.Kho(KyHieuKho,TenKho,LoaiKho,MaCuaHang,DiaChi,DangHoatDong)
 SELECT KyHieuCuaHang,TenCuaHang,'Branch',MaCuaHang,DiaChi,DangHoatDong FROM dbo.CuaHang;

CREATE TABLE dbo.QuyenKho (
 MaTaiKhoan INT NOT NULL REFERENCES dbo.TaiKhoan(MaTaiKhoan),
 MaKho INT NOT NULL REFERENCES dbo.Kho(MaKho),
 HanhDong VARCHAR(30) NOT NULL CHECK(HanhDong IN('Read','Purchase')),
 PRIMARY KEY(MaTaiKhoan,MaKho,HanhDong)
);
CREATE TABLE dbo.NhatKyKho (
 MaNhatKy BIGINT IDENTITY PRIMARY KEY,
 LoaiDoiTuong VARCHAR(30) NOT NULL,
 MaDoiTuong INT NOT NULL,
 HanhDong VARCHAR(30) NOT NULL,
 MaTaiKhoan INT NULL REFERENCES dbo.TaiKhoan(MaTaiKhoan),
 MaNhanVien INT NULL REFERENCES dbo.NhanVien(MaNhanVien),
 LoaiTacNhan VARCHAR(20) NOT NULL CHECK(LoaiTacNhan IN('Account','LocalAdmin')),
 DuLieu NVARCHAR(2000) NULL,
 ThoiDiem DATETIME2(0) NOT NULL DEFAULT SYSUTCDATETIME()
);
ALTER TABLE dbo.PhieuNhapHang ALTER COLUMN MaCuaHang INT NULL;
ALTER TABLE dbo.PhieuNhapHang ADD MaKho INT NOT NULL REFERENCES dbo.Kho(MaKho),
 MaTaiKhoan INT NULL REFERENCES dbo.TaiKhoan(MaTaiKhoan),
 KhoaTao VARCHAR(24) NOT NULL, HashTao VARBINARY(32) NOT NULL,
 KhoaKetThuc VARCHAR(24) NULL, PhienBan ROWVERSION;
GO
CREATE UNIQUE INDEX UX_Nhap_KhoaTao ON dbo.PhieuNhapHang(KhoaTao);
CREATE UNIQUE INDEX UX_Nhap_KhoaKetThuc ON dbo.PhieuNhapHang(KhoaKetThuc) WHERE KhoaKetThuc IS NOT NULL;
ALTER TABLE dbo.ChiTietPhieuNhap DROP CONSTRAINT UQ_PurchaseDetails_Product;
ALTER TABLE dbo.ChiTietPhieuNhap ADD NgaySanXuat DATE NULL, DonViTinhSnapshot NVARCHAR(30) NOT NULL;
GO
ALTER TABLE dbo.ChiTietPhieuNhap ADD CONSTRAINT UQ_NhapDong_SanPham UNIQUE(MaChiTietPhieuNhap,MaSanPham),
 CONSTRAINT CK_NhapDong_Ngay CHECK(NgaySanXuat IS NULL OR HanSuDung IS NULL OR NgaySanXuat<=HanSuDung);

CREATE TABLE dbo.LoHang (
 MaLo INT IDENTITY PRIMARY KEY,
 MaSanPham INT NOT NULL REFERENCES dbo.SanPham(MaSanPham),
 MaChiTietPhieuNhap INT NOT NULL UNIQUE,
 MaLoQuanLy VARCHAR(40) NOT NULL UNIQUE,
 CONSTRAINT FK_Lo_DongNguon FOREIGN KEY(MaChiTietPhieuNhap,MaSanPham) REFERENCES dbo.ChiTietPhieuNhap(MaChiTietPhieuNhap,MaSanPham),
 CONSTRAINT UQ_Lo_SanPham UNIQUE(MaLo,MaSanPham)
);
CREATE TABLE dbo.TonKhoLo (
 MaKho INT NOT NULL REFERENCES dbo.Kho(MaKho),
 MaLo INT NOT NULL REFERENCES dbo.LoHang(MaLo),
 SoLuong INT NOT NULL CHECK(SoLuong>=0),
 NgayCapNhat DATETIME2(0) NOT NULL DEFAULT SYSUTCDATETIME(),
 PRIMARY KEY(MaKho,MaLo)
);
CREATE TABLE dbo.CauHinhTonKho (
 MaKho INT NOT NULL REFERENCES dbo.Kho(MaKho),
 MaSanPham INT NOT NULL REFERENCES dbo.SanPham(MaSanPham),
 DonViTinh NVARCHAR(30) NOT NULL,
 NguongThap INT NOT NULL DEFAULT 50 CHECK(NguongThap>=0),
 NguongCao INT NULL,
 CONSTRAINT CK_Nguong_Cao CHECK(NguongCao IS NULL OR NguongCao>=NguongThap),
 PRIMARY KEY(MaKho,MaSanPham)
);
-- Configure only products with an explicit unit. Missing units remain unconfigured.
INSERT dbo.CauHinhTonKho(MaKho,MaSanPham,DonViTinh)
 SELECT k.MaKho,p.MaSanPham,p.DonViTinh FROM dbo.Kho k CROSS JOIN dbo.SanPham p
 WHERE NULLIF(LTRIM(RTRIM(p.DonViTinh)),N'') IS NOT NULL;

CREATE TABLE dbo.PhanBoLoBan (
 MaChiTietDonHangBan INT NOT NULL REFERENCES dbo.ChiTietDonHangBan(MaChiTietDonHangBan),
 MaLo INT NOT NULL, MaSanPham INT NOT NULL,
 SoLuong INT NOT NULL CHECK(SoLuong>0),
 GiaVon DECIMAL(18,2) NOT NULL CHECK(GiaVon>=0),
 PRIMARY KEY(MaChiTietDonHangBan,MaLo),
 FOREIGN KEY(MaLo,MaSanPham) REFERENCES dbo.LoHang(MaLo,MaSanPham)
);
ALTER TABLE dbo.ChiTietDonHangBan ADD CONSTRAINT UQ_BanDong_SanPham UNIQUE(MaChiTietDonHangBan,MaSanPham);
ALTER TABLE dbo.PhanBoLoBan ADD CONSTRAINT FK_PhanBoBan_DongSanPham FOREIGN KEY(MaChiTietDonHangBan,MaSanPham)
 REFERENCES dbo.ChiTietDonHangBan(MaChiTietDonHangBan,MaSanPham);
ALTER TABLE dbo.ChiTietDieuChinhKho ADD MaLo INT NULL REFERENCES dbo.LoHang(MaLo);

ALTER TABLE dbo.LichSuBienDongKho ALTER COLUMN MaCuaHang INT NULL;
ALTER TABLE dbo.LichSuBienDongKho ADD MaKho INT NOT NULL REFERENCES dbo.Kho(MaKho),
 MaLo INT NOT NULL REFERENCES dbo.LoHang(MaLo),
 MaChiTietPhieuNhap INT NULL REFERENCES dbo.ChiTietPhieuNhap(MaChiTietPhieuNhap),
 MaChiTietDonHangBan INT NULL REFERENCES dbo.ChiTietDonHangBan(MaChiTietDonHangBan);
GO
DROP INDEX UX_Movement_Purchase ON dbo.LichSuBienDongKho;
DROP INDEX UX_Movement_Sale ON dbo.LichSuBienDongKho;
CREATE UNIQUE INDEX UX_Movement_PurchaseLot ON dbo.LichSuBienDongKho(MaChiTietPhieuNhap,MaLo) WHERE MaChiTietPhieuNhap IS NOT NULL;
CREATE UNIQUE INDEX UX_Movement_SaleLot ON dbo.LichSuBienDongKho(MaChiTietDonHangBan,MaLo) WHERE MaChiTietDonHangBan IS NOT NULL;

EXEC sys.sp_rename N'dbo.TonKho',N'TonKho_TruocKhoLo';
DENY INSERT,UPDATE,DELETE ON dbo.TonKho_TruocKhoLo TO salesbi_runtime;
GO
CREATE VIEW dbo.TonKho AS
 SELECT k.MaCuaHang,l.MaSanPham,CONVERT(INT,SUM(CONVERT(BIGINT,t.SoLuong))) AS SoLuong,MAX(t.NgayCapNhat) AS NgayCapNhat
 FROM dbo.TonKhoLo t JOIN dbo.Kho k ON k.MaKho=t.MaKho JOIN dbo.LoHang l ON l.MaLo=t.MaLo
 WHERE k.LoaiKho='Branch' GROUP BY k.MaCuaHang,l.MaSanPham;
GO
CREATE OR ALTER VIEW dbo.vw_TonKhoTheoKho AS
 SELECT k.MaKho,k.KyHieuKho,k.TenKho,k.LoaiKho,k.MaCuaHang,p.MaSanPham,p.MaHangHoa,p.TenSanPham,p.MaNhomSanPham,p.DonViTinh,
 COALESCE(t.SoLuong,0) AS TonGhiSo,CONVERT(BIGINT,0) AS GiuCho,CONVERT(BIGINT,0) AS DangGiao,
 COALESCE(t.SoLuong,0) AS KhaDung,COALESCE(t.CoTheXuat,0) AS CoTheXuat,
 c.NguongThap,c.NguongCao,
 CONVERT(BIT,CASE WHEN c.MaSanPham IS NOT NULL AND c.DonViTinh=p.DonViTinh AND NULLIF(LTRIM(RTRIM(p.DonViTinh)),N'') IS NOT NULL THEN 1 ELSE 0 END) AS DaCauHinh
 FROM dbo.Kho k CROSS JOIN dbo.SanPham p
 LEFT JOIN dbo.CauHinhTonKho c ON c.MaKho=k.MaKho AND c.MaSanPham=p.MaSanPham
 OUTER APPLY(SELECT SUM(CONVERT(BIGINT,b.SoLuong)) AS SoLuong,
 SUM(CASE WHEN d.HanSuDung>=CONVERT(DATE,DATEADD(HOUR,7,SYSUTCDATETIME())) THEN CONVERT(BIGINT,b.SoLuong) ELSE 0 END) AS CoTheXuat
 FROM dbo.TonKhoLo b JOIN dbo.LoHang l ON l.MaLo=b.MaLo JOIN dbo.ChiTietPhieuNhap d ON d.MaChiTietPhieuNhap=l.MaChiTietPhieuNhap
 WHERE b.MaKho=k.MaKho AND l.MaSanPham=p.MaSanPham) t
 WHERE k.DangHoatDong=1 AND p.DangHoatDong=1;
GO
CREATE OR ALTER VIEW dbo.vw_TrangThaiTonKho AS
 SELECT t.MaCuaHang,c.TenCuaHang,t.MaSanPham,t.MaHangHoa,t.TenSanPham,t.NguongThap AS NguongNhapLai,
 t.TonGhiSo AS SoLuong,CASE WHEN t.DaCauHinh=1 AND t.KhaDung<t.NguongThap THEN 1 ELSE 0 END AS CanhBaoTonThap
 FROM dbo.vw_TonKhoTheoKho t JOIN dbo.CuaHang c ON c.MaCuaHang=t.MaCuaHang;
GO

GO
-- ===== 014_ThuTucKhoTong.sql (supplierless procedures) =====
-- Must follow 013 inside the same deployment transaction.
IF @@TRANCOUNT=0 OR OBJECT_ID(N'dbo.Kho') IS NULL THROW 55002,N'Can goi migration kho trong transaction.',1;
GO
CREATE OR ALTER PROCEDURE dbo.usp_TaoKhoChiNhanh @MaCuaHang INT
AS
BEGIN
 SET NOCOUNT ON; SET XACT_ABORT ON;
 BEGIN TRY
  BEGIN TRANSACTION;
  IF NOT EXISTS(SELECT 1 FROM dbo.CuaHang WITH(UPDLOCK,HOLDLOCK) WHERE MaCuaHang=@MaCuaHang) THROW 55105,N'Chi nhanh khong ton tai.',1;
  IF NOT EXISTS(SELECT 1 FROM dbo.Kho WITH(UPDLOCK,HOLDLOCK) WHERE MaCuaHang=@MaCuaHang)
  BEGIN
   INSERT dbo.Kho(KyHieuKho,TenKho,LoaiKho,MaCuaHang,DiaChi,DangHoatDong)
    SELECT KyHieuCuaHang,TenCuaHang,'Branch',MaCuaHang,DiaChi,DangHoatDong FROM dbo.CuaHang WHERE MaCuaHang=@MaCuaHang;
   DECLARE @Kho INT=SCOPE_IDENTITY();
   INSERT dbo.CauHinhTonKho(MaKho,MaSanPham,DonViTinh) SELECT @Kho,MaSanPham,DonViTinh FROM dbo.SanPham WHERE NULLIF(LTRIM(RTRIM(DonViTinh)),N'') IS NOT NULL;
  END;
  COMMIT;
 END TRY
 BEGIN CATCH
  IF @@TRANCOUNT>0 ROLLBACK; THROW;
 END CATCH
END;
GO
CREATE OR ALTER PROCEDURE dbo.usp_KiemTraQuyenNhapKho
 @MaKho INT,@MaTaiKhoan INT=NULL,@AdminCucBo BIT=0
AS
BEGIN
 SET NOCOUNT ON;
 IF NOT EXISTS(SELECT 1 FROM dbo.Kho WHERE MaKho=@MaKho AND LoaiKho='Central' AND DangHoatDong=1)
  THROW 55101,N'Kho tong khong hop le.',1;
 IF @AdminCucBo=1 AND @MaTaiKhoan IS NULL RETURN;
 IF NOT EXISTS(SELECT 1 FROM dbo.TaiKhoan a JOIN dbo.VaiTro v ON v.MaVaiTro=a.MaVaiTro
  JOIN dbo.NhanVien n ON n.MaNhanVien=a.MaNhanVien
  WHERE a.MaTaiKhoan=@MaTaiKhoan AND a.DangHoatDong=1 AND n.DangHoatDong=1
  AND (v.KyHieuVaiTro='Admin' OR EXISTS(SELECT 1 FROM dbo.QuyenKho q WHERE q.MaTaiKhoan=a.MaTaiKhoan AND q.MaKho=@MaKho AND q.HanhDong='Purchase')))
  THROW 55102,N'Khong co quyen nhap tai kho nay.',1;
END;
GO
CREATE OR ALTER PROCEDURE dbo.usp_LuuPhieuNhapKhoTong
 @MaKho INT,@MaNhanVien INT,@MaTaiKhoan INT=NULL,@AdminCucBo BIT=0,
 @DuLieu NVARCHAR(MAX),@KhoaTao VARCHAR(24),@MaPhieuNhap INT=NULL,@PhienBan BINARY(8)=NULL
AS
BEGIN
 SET NOCOUNT ON; SET XACT_ABORT ON;
 BEGIN TRY
  BEGIN TRANSACTION;
  EXEC dbo.usp_KiemTraQuyenNhapKho @MaKho,@MaTaiKhoan,@AdminCucBo;
  IF NOT EXISTS(SELECT 1 FROM dbo.NhanVien WHERE MaNhanVien=@MaNhanVien AND DangHoatDong=1)
   THROW 55104,N'Chon nhan vien thuc te dang hoat dong.',1;
  IF @AdminCucBo=0 AND NOT EXISTS(SELECT 1 FROM dbo.TaiKhoan WHERE MaTaiKhoan=@MaTaiKhoan AND (MaNhanVien=@MaNhanVien OR MaVaiTro IN(SELECT MaVaiTro FROM dbo.VaiTro WHERE KyHieuVaiTro='Admin')))
   THROW 55102,N'Nhan vien khong khop tai khoan.',1;
  DECLARE @Dong TABLE(MaSanPham INT,SoLuong INT,DonGiaNhap DECIMAL(18,2),HanSuDung DATE,NgaySanXuat DATE);
  IF ISJSON(@DuLieu)<>1 THROW 55105,N'Dong nhap khong hop le.',1;
  INSERT @Dong SELECT productId,quantity,cost,expiry,manufacturedAt FROM OPENJSON(@DuLieu)
   WITH(productId INT,quantity INT,cost DECIMAL(18,2),expiry DATE,manufacturedAt DATE);
  IF (SELECT COUNT(*) FROM @Dong) NOT BETWEEN 1 AND 50 OR EXISTS(SELECT 1 FROM @Dong d LEFT JOIN dbo.SanPham p ON p.MaSanPham=d.MaSanPham
   WHERE p.MaSanPham IS NULL OR p.DangHoatDong=0 OR NULLIF(LTRIM(RTRIM(p.DonViTinh)),N'') IS NULL
   OR d.SoLuong IS NULL OR d.SoLuong NOT BETWEEN 1 AND 1000000 OR d.DonGiaNhap IS NULL OR d.DonGiaNhap<0
   OR d.HanSuDung IS NULL OR d.HanSuDung<CONVERT(DATE,DATEADD(HOUR,7,SYSUTCDATETIME())) OR d.NgaySanXuat>d.HanSuDung)
   THROW 55105,N'Kiem tra san pham, don vi, so luong, gia va han dung.',1;
  DECLARE @Hash VARBINARY(32)=HASHBYTES('SHA2_256',CONCAT(@MaKho,'|',@MaNhanVien,'|',COALESCE(@MaTaiKhoan,0),'|',@DuLieu));
  IF @MaPhieuNhap IS NULL
  BEGIN
   DECLARE @DaCo INT,@HashCu VARBINARY(32);
   SELECT @DaCo=MaPhieuNhap,@HashCu=HashTao FROM dbo.PhieuNhapHang WITH(UPDLOCK,HOLDLOCK) WHERE KhoaTao=@KhoaTao;
   IF @DaCo IS NOT NULL
   BEGIN
    IF @HashCu<>@Hash THROW 55106,N'Khoa tao da dung voi noi dung khac.',1;
    COMMIT; SELECT @DaCo AS id; RETURN;
   END;
   INSERT dbo.PhieuNhapHang(SoPhieuNhap,MaCuaHang,MaNhanVien,MaKho,MaTaiKhoan,KhoaTao,HashTao)
    VALUES(CONCAT('PN_',@KhoaTao),NULL,@MaNhanVien,@MaKho,@MaTaiKhoan,@KhoaTao,@Hash);
   SET @MaPhieuNhap=SCOPE_IDENTITY();
  END
  ELSE
  BEGIN
   IF NOT EXISTS(SELECT 1 FROM dbo.PhieuNhapHang WITH(UPDLOCK,HOLDLOCK) WHERE MaPhieuNhap=@MaPhieuNhap AND MaKho=@MaKho AND TrangThai='Draft' AND PhienBan=@PhienBan)
    THROW 55107,N'Phieu da thay doi hoac khong con nhap.',1;
   UPDATE dbo.PhieuNhapHang SET MaNhanVien=@MaNhanVien WHERE MaPhieuNhap=@MaPhieuNhap;
   DELETE dbo.ChiTietPhieuNhap WHERE MaPhieuNhap=@MaPhieuNhap;
  END;
  INSERT dbo.ChiTietPhieuNhap(MaPhieuNhap,MaSanPham,SoLuong,DonGiaNhap,HanSuDung,NgaySanXuat,DonViTinhSnapshot)
   SELECT @MaPhieuNhap,d.MaSanPham,d.SoLuong,d.DonGiaNhap,d.HanSuDung,d.NgaySanXuat,p.DonViTinh FROM @Dong d JOIN dbo.SanPham p ON p.MaSanPham=d.MaSanPham;
  UPDATE dbo.PhieuNhapHang SET TongTien=(SELECT SUM(ThanhTien) FROM dbo.ChiTietPhieuNhap WHERE MaPhieuNhap=@MaPhieuNhap) WHERE MaPhieuNhap=@MaPhieuNhap;
  INSERT dbo.NhatKyKho(LoaiDoiTuong,MaDoiTuong,HanhDong,MaTaiKhoan,MaNhanVien,LoaiTacNhan)
   VALUES('Purchase',@MaPhieuNhap,'Save',@MaTaiKhoan,@MaNhanVien,CASE WHEN @AdminCucBo=1 THEN 'LocalAdmin' ELSE 'Account' END);
  COMMIT; SELECT @MaPhieuNhap AS id;
 END TRY
 BEGIN CATCH
  IF @@TRANCOUNT>0 ROLLBACK; THROW;
 END CATCH
END;
GO
CREATE OR ALTER PROCEDURE dbo.usp_XacNhanPhieuNhap
 @MaPhieuNhap INT,@MaTaiKhoan INT=NULL,@AdminCucBo BIT=0,@PhienBan BINARY(8)=NULL,@KhoaThaoTac VARCHAR(24)=NULL,@Huy BIT=0
AS
BEGIN
 SET NOCOUNT ON; SET XACT_ABORT ON;
 BEGIN TRY
  BEGIN TRANSACTION;
  DECLARE @Kho INT,@NhanVien INT,@TrangThai VARCHAR(15),@Version BINARY(8),@KhoaCu VARCHAR(24);
  SELECT @Kho=MaKho,@NhanVien=MaNhanVien,@TrangThai=TrangThai,@Version=PhienBan,@KhoaCu=KhoaKetThuc FROM dbo.PhieuNhapHang WITH(UPDLOCK,HOLDLOCK) WHERE MaPhieuNhap=@MaPhieuNhap;
  IF @Kho IS NULL THROW 55108,N'Khong tim thay phieu nhap.',1;
  EXEC dbo.usp_KiemTraQuyenNhapKho @Kho,@MaTaiKhoan,@AdminCucBo;
  IF LEN(@KhoaThaoTac)<>24 OR @KhoaThaoTac IS NULL THROW 55105,N'Thieu khoa thao tac.',1;
  IF @TrangThai=CASE WHEN @Huy=1 THEN 'Cancelled' ELSE 'Confirmed' END AND @KhoaCu=@KhoaThaoTac
  BEGIN COMMIT; RETURN; END;
  IF @TrangThai<>'Draft' OR @PhienBan IS NULL OR @Version<>@PhienBan THROW 55107,N'Phieu da thay doi hoac ket thuc.',1;
  IF @Huy=1
   UPDATE dbo.PhieuNhapHang SET TrangThai='Cancelled',KhoaKetThuc=@KhoaThaoTac WHERE MaPhieuNhap=@MaPhieuNhap;
  ELSE
  BEGIN
   IF NOT EXISTS(SELECT 1 FROM dbo.NhanVien WHERE MaNhanVien=@NhanVien AND DangHoatDong=1)
    THROW 55104,N'Nhan vien da ngung hoat dong.',1;
   IF NOT EXISTS(SELECT 1 FROM dbo.ChiTietPhieuNhap WHERE MaPhieuNhap=@MaPhieuNhap) OR EXISTS(
    SELECT 1 FROM dbo.ChiTietPhieuNhap d JOIN dbo.SanPham p ON p.MaSanPham=d.MaSanPham WHERE d.MaPhieuNhap=@MaPhieuNhap AND
    (p.DangHoatDong=0 OR NULLIF(LTRIM(RTRIM(p.DonViTinh)),N'') IS NULL OR d.DonViTinhSnapshot<>p.DonViTinh OR d.HanSuDung IS NULL OR d.HanSuDung<CONVERT(DATE,DATEADD(HOUR,7,SYSUTCDATETIME()))))
    THROW 55105,N'San pham, don vi hoac han dung khong hop le.',1;
   DECLARE @Dong INT,@SanPham INT,@Luong INT,@Lo INT,@Lock INT,@Resource NVARCHAR(255);
   DECLARE nhap CURSOR LOCAL FAST_FORWARD FOR SELECT MaChiTietPhieuNhap,MaSanPham,SoLuong FROM dbo.ChiTietPhieuNhap WHERE MaPhieuNhap=@MaPhieuNhap ORDER BY MaSanPham,MaChiTietPhieuNhap;
   OPEN nhap; FETCH NEXT FROM nhap INTO @Dong,@SanPham,@Luong;
   WHILE @@FETCH_STATUS=0
   BEGIN
    SET @Resource=CONCAT('Stock:',@Kho,':',@SanPham);
    EXEC @Lock=sys.sp_getapplock @Resource=@Resource,@LockMode='Exclusive',@LockOwner='Transaction',@LockTimeout=5000;
    IF @Lock<0 THROW 55109,N'Kho dang duoc cap nhat, vui long thu lai.',1;
    IF (SELECT COALESCE(SUM(CONVERT(BIGINT,t.SoLuong)),0) FROM dbo.TonKhoLo t JOIN dbo.LoHang l ON l.MaLo=t.MaLo WHERE t.MaKho=@Kho AND l.MaSanPham=@SanPham)+@Luong>2147483647
     THROW 55105,N'Tong ton san pham vuot gioi han so luong.',1;
    INSERT dbo.LoHang(MaSanPham,MaChiTietPhieuNhap,MaLoQuanLy) VALUES(@SanPham,@Dong,CONCAT('LO_',@MaPhieuNhap,'_',@Dong));
    SET @Lo=SCOPE_IDENTITY();
    INSERT dbo.TonKhoLo(MaKho,MaLo,SoLuong) VALUES(@Kho,@Lo,@Luong);
    INSERT dbo.LichSuBienDongKho(MaCuaHang,MaKho,MaLo,MaSanPham,MaNhanVien,LoaiBienDong,SoLuongThayDoi,TonSauBienDong,MaPhieuNhap,MaChiTietPhieuNhap)
     VALUES(NULL,@Kho,@Lo,@SanPham,@NhanVien,'PURCHASE_IN',@Luong,@Luong,@MaPhieuNhap,@Dong);
    FETCH NEXT FROM nhap INTO @Dong,@SanPham,@Luong;
   END;
   CLOSE nhap; DEALLOCATE nhap;
   UPDATE dbo.PhieuNhapHang SET TrangThai='Confirmed',NgayXacNhan=SYSUTCDATETIME(),KhoaKetThuc=@KhoaThaoTac WHERE MaPhieuNhap=@MaPhieuNhap;
  END;
  INSERT dbo.NhatKyKho(LoaiDoiTuong,MaDoiTuong,HanhDong,MaTaiKhoan,MaNhanVien,LoaiTacNhan)
   VALUES('Purchase',@MaPhieuNhap,CASE WHEN @Huy=1 THEN 'Cancel' ELSE 'Confirm' END,@MaTaiKhoan,@NhanVien,CASE WHEN @AdminCucBo=1 THEN 'LocalAdmin' ELSE 'Account' END);
  COMMIT;
 END TRY
 BEGIN CATCH
  IF @@TRANCOUNT>0 ROLLBACK; THROW;
 END CATCH
END;
GO
GRANT EXECUTE ON dbo.usp_LuuPhieuNhapKhoTong TO salesbi_runtime;
GRANT EXECUTE ON dbo.usp_XacNhanPhieuNhap TO salesbi_runtime;
GO
CREATE OR ALTER PROCEDURE dbo.usp_HoanTatDonHangBan @MaDonHangBan INT
AS
BEGIN
 SET NOCOUNT ON; SET XACT_ABORT ON;
 BEGIN TRY
  BEGIN TRANSACTION;
  DECLARE @Kho INT,@CuaHang INT,@NhanVien INT,@TrangThai VARCHAR(15);
  SELECT @CuaHang=MaCuaHang,@NhanVien=MaNhanVien,@TrangThai=TrangThai FROM dbo.DonHangBan WITH(UPDLOCK,HOLDLOCK) WHERE MaDonHangBan=@MaDonHangBan;
  IF @CuaHang IS NULL THROW 52001,N'Khong tim thay don.',1;
  IF @TrangThai NOT IN('Draft','Processing') THROW 52002,N'Don da ket thuc.',1;
  SELECT @Kho=MaKho FROM dbo.Kho WHERE MaCuaHang=@CuaHang AND LoaiKho='Branch' AND DangHoatDong=1;
  IF @Kho IS NULL THROW 52004,N'Kho chi nhanh khong san sang.',1;
  IF NOT EXISTS(SELECT 1 FROM dbo.ChiTietDonHangBan WHERE MaDonHangBan=@MaDonHangBan) THROW 52003,N'Don chua co san pham.',1;
  DECLARE @Dong INT,@SanPham INT,@Can INT,@Lo INT,@Co INT,@Lay INT,@Gia DECIMAL(18,2),@Lock INT,@Resource NVARCHAR(255);
  DECLARE ban CURSOR LOCAL FAST_FORWARD FOR SELECT MaChiTietDonHangBan,MaSanPham,SoLuong FROM dbo.ChiTietDonHangBan WHERE MaDonHangBan=@MaDonHangBan ORDER BY MaSanPham;
  OPEN ban; FETCH NEXT FROM ban INTO @Dong,@SanPham,@Can;
  WHILE @@FETCH_STATUS=0
  BEGIN
   SET @Resource=CONCAT('Stock:',@Kho,':',@SanPham);
   EXEC @Lock=sys.sp_getapplock @Resource=@Resource,@LockMode='Exclusive',@LockOwner='Transaction',@LockTimeout=5000;
   IF @Lock<0 THROW 55109,N'Kho dang duoc cap nhat.',1;
   WHILE @Can>0
   BEGIN
    SET @Lo=NULL;
    SELECT TOP(1) @Lo=t.MaLo,@Co=t.SoLuong,@Gia=d.DonGiaNhap FROM dbo.TonKhoLo t WITH(UPDLOCK,HOLDLOCK)
     JOIN dbo.LoHang l ON l.MaLo=t.MaLo JOIN dbo.ChiTietPhieuNhap d ON d.MaChiTietPhieuNhap=l.MaChiTietPhieuNhap
     WHERE t.MaKho=@Kho AND l.MaSanPham=@SanPham AND t.SoLuong>0 AND d.HanSuDung>=CONVERT(DATE,DATEADD(HOUR,7,SYSUTCDATETIME()))
     ORDER BY d.HanSuDung,t.MaLo;
    IF @Lo IS NULL THROW 52004,N'Khong du ton lo con han tai chi nhanh.',1;
    SET @Lay=CASE WHEN @Co<@Can THEN @Co ELSE @Can END;
    UPDATE dbo.TonKhoLo SET SoLuong=SoLuong-@Lay,NgayCapNhat=SYSUTCDATETIME() WHERE MaKho=@Kho AND MaLo=@Lo;
    INSERT dbo.PhanBoLoBan(MaChiTietDonHangBan,MaLo,MaSanPham,SoLuong,GiaVon) VALUES(@Dong,@Lo,@SanPham,@Lay,@Gia);
    INSERT dbo.LichSuBienDongKho(MaCuaHang,MaKho,MaLo,MaSanPham,MaNhanVien,LoaiBienDong,SoLuongThayDoi,TonSauBienDong,MaDonHangBan,MaChiTietDonHangBan)
     VALUES(@CuaHang,@Kho,@Lo,@SanPham,@NhanVien,'SALE_OUT',-@Lay,@Co-@Lay,@MaDonHangBan,@Dong);
    SET @Can=@Can-@Lay;
   END;
   FETCH NEXT FROM ban INTO @Dong,@SanPham,@Can;
  END;
  CLOSE ban; DEALLOCATE ban;
  UPDATE dbo.DonHangBan SET TrangThai='Completed',NgayHoanTat=SYSUTCDATETIME(),TongTien=(SELECT SUM(ThanhTien) FROM dbo.ChiTietDonHangBan WHERE MaDonHangBan=@MaDonHangBan) WHERE MaDonHangBan=@MaDonHangBan;
  COMMIT;
 END TRY
 BEGIN CATCH
  IF @@TRANCOUNT>0 ROLLBACK; THROW;
 END CATCH
END;
GO
CREATE OR ALTER PROCEDURE dbo.usp_DuyetDieuChinhKho @MaPhieuDieuChinh INT,@MaNhanVienDuyet INT
AS
BEGIN
 SET NOCOUNT ON; SET XACT_ABORT ON;
 BEGIN TRY
  BEGIN TRANSACTION;
  DECLARE @Kho INT,@CuaHang INT,@TrangThai VARCHAR(15);
  SELECT @CuaHang=MaCuaHang,@TrangThai=TrangThai FROM dbo.PhieuDieuChinhKho WITH(UPDLOCK,HOLDLOCK) WHERE MaPhieuDieuChinh=@MaPhieuDieuChinh;
  IF @CuaHang IS NULL THROW 53001,N'Khong tim thay phieu.',1;
  IF @TrangThai<>'Draft' THROW 53002,N'Phieu da duyet.',1;
  IF NOT EXISTS(SELECT 1 FROM dbo.NhanVien WHERE MaNhanVien=@MaNhanVienDuyet AND DangHoatDong=1) THROW 53003,N'Nguoi duyet khong hop le.',1;
  SELECT @Kho=MaKho FROM dbo.Kho WHERE MaCuaHang=@CuaHang AND DangHoatDong=1;
  IF @Kho IS NULL OR NOT EXISTS(SELECT 1 FROM dbo.ChiTietDieuChinhKho WHERE MaPhieuDieuChinh=@MaPhieuDieuChinh) THROW 53004,N'Kho hoac dong dieu chinh khong hop le.',1;
  DECLARE @Lo INT,@SanPham INT,@Delta INT,@Ton INT,@Lock INT,@Resource NVARCHAR(255);
  DECLARE dc CURSOR LOCAL FAST_FORWARD FOR SELECT MaLo,MaSanPham,SoLuongThayDoi FROM dbo.ChiTietDieuChinhKho WHERE MaPhieuDieuChinh=@MaPhieuDieuChinh ORDER BY MaSanPham;
  OPEN dc; FETCH NEXT FROM dc INTO @Lo,@SanPham,@Delta;
  WHILE @@FETCH_STATUS=0
  BEGIN
   SET @Resource=CONCAT('Stock:',@Kho,':',@SanPham);
   EXEC @Lock=sys.sp_getapplock @Resource=@Resource,@LockMode='Exclusive',@LockOwner='Transaction',@LockTimeout=5000;
   IF @Lock<0 THROW 55109,N'Kho dang duoc cap nhat.',1;
   SET @Ton=NULL;
   SELECT @Ton=t.SoLuong FROM dbo.TonKhoLo t WITH(UPDLOCK,HOLDLOCK) JOIN dbo.LoHang l ON l.MaLo=t.MaLo WHERE t.MaKho=@Kho AND t.MaLo=@Lo AND l.MaSanPham=@SanPham;
   IF @Ton IS NULL OR CONVERT(BIGINT,@Ton)+@Delta NOT BETWEEN 0 AND 2147483647 THROW 53005,N'Can lo nguon hop le va ton sau dieu chinh khong am.',1;
   UPDATE dbo.TonKhoLo SET SoLuong=SoLuong+@Delta,NgayCapNhat=SYSUTCDATETIME() WHERE MaKho=@Kho AND MaLo=@Lo;
   INSERT dbo.LichSuBienDongKho(MaCuaHang,MaKho,MaLo,MaSanPham,MaNhanVien,LoaiBienDong,SoLuongThayDoi,TonSauBienDong,MaPhieuDieuChinh)
    VALUES(@CuaHang,@Kho,@Lo,@SanPham,@MaNhanVienDuyet,CASE WHEN @Delta>0 THEN 'ADJUST_IN' ELSE 'ADJUST_OUT' END,@Delta,@Ton+@Delta,@MaPhieuDieuChinh);
   FETCH NEXT FROM dc INTO @Lo,@SanPham,@Delta;
  END;
  CLOSE dc; DEALLOCATE dc;
  UPDATE dbo.PhieuDieuChinhKho SET TrangThai='Approved',MaNhanVienDuyet=@MaNhanVienDuyet,NgayDuyet=SYSUTCDATETIME() WHERE MaPhieuDieuChinh=@MaPhieuDieuChinh;
  COMMIT;
 END TRY
 BEGIN CATCH
  IF @@TRANCOUNT>0 ROLLBACK; THROW;
 END CATCH
END;
GO
GRANT SELECT ON dbo.Kho TO salesbi_runtime;
GRANT SELECT ON dbo.QuyenKho TO salesbi_runtime;
GRANT SELECT ON dbo.PhieuNhapHang TO salesbi_runtime;
GRANT SELECT ON dbo.ChiTietPhieuNhap TO salesbi_runtime;
GRANT SELECT ON dbo.LoHang TO salesbi_runtime;
GRANT SELECT ON dbo.TonKhoLo TO salesbi_runtime;
GRANT SELECT ON dbo.TonKho TO salesbi_runtime;
GRANT SELECT ON dbo.vw_TonKhoTheoKho TO salesbi_runtime;
GRANT SELECT ON dbo.CauHinhTonKho TO salesbi_runtime;
GRANT UPDATE ON dbo.Kho TO salesbi_runtime;
GRANT INSERT,DELETE ON dbo.QuyenKho TO salesbi_runtime;
GRANT INSERT,UPDATE ON dbo.CauHinhTonKho TO salesbi_runtime;
GRANT INSERT ON dbo.NhatKyKho TO salesbi_runtime;
GRANT UPDATE ON dbo.SanPham(DonViTinh) TO salesbi_runtime;
GRANT EXECUTE ON dbo.usp_LuuPhieuNhapKhoTong TO salesbi_runtime;
GRANT EXECUTE ON dbo.usp_XacNhanPhieuNhap TO salesbi_runtime;
GRANT EXECUTE ON dbo.usp_TaoKhoChiNhanh TO salesbi_runtime;
DENY INSERT,UPDATE,DELETE ON dbo.TonKhoLo TO salesbi_runtime;
DENY INSERT,UPDATE,DELETE ON dbo.LichSuBienDongKho TO salesbi_runtime;
DENY INSERT,UPDATE,DELETE ON dbo.LoHang TO salesbi_runtime;
DENY INSERT,UPDATE,DELETE ON dbo.PhanBoLoBan TO salesbi_runtime;
GO

GO
-- ===== 028_DuyetPhieuNhapKhoTong.sql =====
/*
  028: Separate central receipt creation from managerial confirmation.
  Additive migration. Existing receipt history is preserved; prior confirmations
  remain attributable through dbo.NhatKyKho, while new confirmations are copied
  to the receipt header.
  Do not run on production without backup/restore rehearsal and approval.
*/
IF DB_NAME()<>N'QuanLyBanHangBI' AND DB_NAME() NOT LIKE N'SalesBI_WarehouseTest[_]%'
 THROW 56028,N'Sai database dich cho migration 028.',1;
IF @@TRANCOUNT=0 THROW 56028,N'Migration 028 can transaction bao ngoai.',1;
IF OBJECT_ID(N'dbo.PhieuNhapHang',N'U') IS NULL OR OBJECT_ID(N'dbo.usp_XacNhanPhieuNhap',N'P') IS NULL
 THROW 56028,N'Thieu schema/procedure phieu nhap kho tong.',1;
IF COL_LENGTH(N'dbo.PhieuNhapHang',N'MaTaiKhoanXacNhan') IS NOT NULL
 THROW 56028,N'Migration 028 da duoc ap dung hoac cot da ton tai.',1;
GO
ALTER TABLE dbo.PhieuNhapHang ADD
 MaTaiKhoanXacNhan INT NULL REFERENCES dbo.TaiKhoan(MaTaiKhoan),
 MaNhanVienXacNhan INT NULL REFERENCES dbo.NhanVien(MaNhanVien);
GO
CREATE OR ALTER PROCEDURE dbo.usp_XacNhanPhieuNhapV2
 @MaPhieuNhap INT,@MaTaiKhoan INT=NULL,@AdminCucBo BIT=0,
 @PhienBan BINARY(8)=NULL,@KhoaThaoTac VARCHAR(24)=NULL,@Huy BIT=0
AS
BEGIN
 SET NOCOUNT ON; SET XACT_ABORT ON;
 BEGIN TRY
  BEGIN TRANSACTION;
  DECLARE @Kho INT,@TrangThai VARCHAR(15),@NguoiLap INT,@TaiKhoanLap INT,
          @VaiTro VARCHAR(30),@NhanVien INT,@Admin BIT=0;
  SELECT @Kho=MaKho,@TrangThai=TrangThai,@NguoiLap=MaNhanVien,@TaiKhoanLap=MaTaiKhoan
   FROM dbo.PhieuNhapHang WITH(UPDLOCK,HOLDLOCK) WHERE MaPhieuNhap=@MaPhieuNhap;
  IF @Kho IS NULL THROW 56028,N'Khong tim thay phieu nhap.',1;
  IF @AdminCucBo=1 AND @MaTaiKhoan IS NULL SET @Admin=1;
  ELSE
  BEGIN
   SELECT @VaiTro=v.KyHieuVaiTro,@NhanVien=a.MaNhanVien
    FROM dbo.TaiKhoan a JOIN dbo.VaiTro v ON v.MaVaiTro=a.MaVaiTro
    JOIN dbo.NhanVien n ON n.MaNhanVien=a.MaNhanVien
    WHERE a.MaTaiKhoan=@MaTaiKhoan AND a.DangHoatDong=1 AND n.DangHoatDong=1;
   IF @VaiTro='Admin' SET @Admin=1;
   IF @VaiTro IS NULL OR @VaiTro NOT IN('StoreManager','Admin') THROW 56029,N'Chi quan ly kho tong moi duoc xac nhan.',1;
   IF @VaiTro<>'Admin' AND NOT EXISTS(
    SELECT 1 FROM dbo.PhanCongKhoTong p WHERE p.MaTaiKhoan=@MaTaiKhoan AND p.MaKho=@Kho AND p.DangHoatDong=1
   ) THROW 56029,N'Quan ly khong duoc phan cong tai kho tong nay.',1;
   IF @TaiKhoanLap=@MaTaiKhoan OR @NguoiLap=@NhanVien THROW 56030,N'Nguoi lap khong duoc tu xac nhan.',1;
  END;
  EXEC dbo.usp_XacNhanPhieuNhap @MaPhieuNhap,@MaTaiKhoan,@AdminCucBo,@PhienBan,@KhoaThaoTac,@Huy;
  IF @Huy=0 AND @TrangThai='Draft'
   UPDATE dbo.PhieuNhapHang SET MaTaiKhoanXacNhan=@MaTaiKhoan,MaNhanVienXacNhan=@NhanVien
    WHERE MaPhieuNhap=@MaPhieuNhap AND TrangThai='Confirmed';
  COMMIT;
 END TRY
 BEGIN CATCH
  IF @@TRANCOUNT>0 ROLLBACK; THROW;
 END CATCH
END;
GO
GRANT EXECUTE ON dbo.usp_XacNhanPhieuNhapV2 TO salesbi_runtime;
DENY EXECUTE ON dbo.usp_XacNhanPhieuNhap TO salesbi_runtime;
GO

GO
-- ===== 015_YeuCauVaChuyenKho.sql (consolidated) =====
-- Candidate phase-3 schema. Run 015/016 together through a reviewed transaction.
IF DB_NAME()<>N'QuanLyBanHangBI' AND DB_NAME() NOT LIKE N'SalesBI_WarehouseTest[_]%'
 THROW 55200,N'Sai database dich.',1;
IF @@TRANCOUNT=0 OR OBJECT_ID(N'dbo.TonKho',N'V') IS NULL THROW 55200,N'Can transaction va schema 013/014.',1;
IF OBJECT_ID(N'dbo.YeuCauCapHang') IS NOT NULL THROW 55200,N'Schema cap hang da ton tai.',1;

DECLARE @permissionCheck SYSNAME=(SELECT name FROM sys.check_constraints WHERE parent_object_id=OBJECT_ID('dbo.QuyenKho'));
IF @permissionCheck IS NULL THROW 55200,N'Khong tim thay rang buoc QuyenKho.',1;
DECLARE @dropPermissionCheck NVARCHAR(300)=N'ALTER TABLE dbo.QuyenKho DROP CONSTRAINT '+QUOTENAME(@permissionCheck);
EXEC(@dropPermissionCheck);
ALTER TABLE dbo.QuyenKho ADD CONSTRAINT CK_QuyenKho_HanhDong CHECK(HanhDong IN('Read','Purchase','Transfer','Receive'));

CREATE TABLE dbo.YeuCauCapHang (
 MaYeuCau INT IDENTITY PRIMARY KEY,
 SoYeuCau VARCHAR(30) NOT NULL UNIQUE,
 MaKhoDich INT NOT NULL REFERENCES dbo.Kho(MaKho),
 MaNhanVien INT NOT NULL REFERENCES dbo.NhanVien(MaNhanVien),
 GhiChu NVARCHAR(500) NOT NULL DEFAULT N'',
 TrangThai VARCHAR(15) NOT NULL DEFAULT 'Draft' CHECK(TrangThai IN('Draft','Submitted','Approved','Fulfilled','Rejected','Cancelled')),
 NgayTao DATETIME2(0) NOT NULL DEFAULT SYSUTCDATETIME(),
 PhienBan ROWVERSION
);
CREATE TABLE dbo.ChiTietYeuCauCapHang (
 MaDongYeuCau INT IDENTITY PRIMARY KEY,
 MaYeuCau INT NOT NULL REFERENCES dbo.YeuCauCapHang(MaYeuCau),
 MaSanPham INT NOT NULL REFERENCES dbo.SanPham(MaSanPham),
 SoLuong INT NOT NULL CHECK(SoLuong BETWEEN 1 AND 1000000),
 DonViTinh NVARCHAR(30) NOT NULL,
 UNIQUE(MaYeuCau,MaSanPham),
 CONSTRAINT UQ_DongYeuCau_Nguon UNIQUE(MaDongYeuCau,MaYeuCau,MaSanPham)
);
CREATE TABLE dbo.PhieuChuyenKho (
 MaPhieuChuyen INT IDENTITY PRIMARY KEY,
 SoPhieuChuyen VARCHAR(30) NOT NULL UNIQUE,
 MaYeuCau INT NOT NULL UNIQUE REFERENCES dbo.YeuCauCapHang(MaYeuCau),
 MaKhoNguon INT NOT NULL REFERENCES dbo.Kho(MaKho),
 MaKhoDich INT NOT NULL REFERENCES dbo.Kho(MaKho),
 MaNhanVien INT NOT NULL REFERENCES dbo.NhanVien(MaNhanVien),
 TrangThai VARCHAR(15) NOT NULL DEFAULT 'Draft' CHECK(TrangThai IN('Draft','Approved','Shipping','Incident','Received','Cancelled')),
 NgayTao DATETIME2(0) NOT NULL DEFAULT SYSUTCDATETIME(),
 NgayGiao DATETIME2(0) NULL,
 NgayNhan DATETIME2(0) NULL,
 MaNhanVienNhan INT NULL REFERENCES dbo.NhanVien(MaNhanVien),
 PhienBan ROWVERSION,
 CHECK(MaKhoNguon<>MaKhoDich),
 CONSTRAINT UQ_Chuyen_YeuCau UNIQUE(MaPhieuChuyen,MaYeuCau),
 CONSTRAINT UQ_Chuyen_KhoNguon UNIQUE(MaPhieuChuyen,MaKhoNguon)
);
CREATE INDEX IX_Chuyen_TrangThai ON dbo.PhieuChuyenKho(TrangThai,MaKhoNguon,MaKhoDich);
CREATE TABLE dbo.PhanBoLoChuyen (
 MaPhieuChuyen INT NOT NULL,
 MaYeuCau INT NOT NULL,
 MaDongYeuCau INT NOT NULL,
 MaKhoNguon INT NOT NULL,
 MaSanPham INT NOT NULL,
 MaLo INT NOT NULL,
 SoLuong INT NOT NULL CHECK(SoLuong>0),
 PRIMARY KEY(MaPhieuChuyen,MaLo),
 FOREIGN KEY(MaPhieuChuyen,MaYeuCau) REFERENCES dbo.PhieuChuyenKho(MaPhieuChuyen,MaYeuCau),
 FOREIGN KEY(MaPhieuChuyen,MaKhoNguon) REFERENCES dbo.PhieuChuyenKho(MaPhieuChuyen,MaKhoNguon),
 FOREIGN KEY(MaDongYeuCau,MaYeuCau,MaSanPham) REFERENCES dbo.ChiTietYeuCauCapHang(MaDongYeuCau,MaYeuCau,MaSanPham),
 FOREIGN KEY(MaKhoNguon,MaLo) REFERENCES dbo.TonKhoLo(MaKho,MaLo),
 FOREIGN KEY(MaLo,MaSanPham) REFERENCES dbo.LoHang(MaLo,MaSanPham)
);
CREATE INDEX IX_PhanBoChuyen_KhoLo ON dbo.PhanBoLoChuyen(MaKhoNguon,MaLo) INCLUDE(SoLuong);
CREATE TABLE dbo.SuCoNhanHang (
 MaSuCo INT IDENTITY PRIMARY KEY,
 MaPhieuChuyen INT NOT NULL REFERENCES dbo.PhieuChuyenKho(MaPhieuChuyen),
 MoTa NVARCHAR(1000) NOT NULL,
 DuLieuKiemNhan NVARCHAR(MAX) NOT NULL CHECK(ISJSON(DuLieuKiemNhan)=1),
 BangChung NVARCHAR(1000) NOT NULL DEFAULT N'',
 DaXuLy BIT NOT NULL DEFAULT 0,
 KetQuaXuLy NVARCHAR(1000) NULL,
 BangChungXuLy NVARCHAR(1000) NULL,
 NgayTao DATETIME2(0) NOT NULL DEFAULT SYSUTCDATETIME(),
 NgayXuLy DATETIME2(0) NULL
);
CREATE TABLE dbo.KhoaThaoTacKho (
 Khoa VARCHAR(24) NOT NULL PRIMARY KEY,
 HashDuLieu VARBINARY(32) NOT NULL,
 MaChungTu INT NOT NULL,
 DoiTuong VARCHAR(20) NOT NULL CHECK(DoiTuong IN('StockRequest','Transfer')),
 HanhDong VARCHAR(20) NOT NULL,
 NgayTao DATETIME2(0) NOT NULL DEFAULT SYSUTCDATETIME()
);
ALTER TABLE dbo.LichSuBienDongKho ADD MaPhieuChuyen INT NULL REFERENCES dbo.PhieuChuyenKho(MaPhieuChuyen);
GO
ALTER TABLE dbo.LichSuBienDongKho DROP CONSTRAINT CK_Movement_Source,CK_Movement_Sign;
ALTER TABLE dbo.LichSuBienDongKho ADD CONSTRAINT CK_Movement_Source CHECK(
 (CASE WHEN MaPhieuNhap IS NOT NULL THEN 1 ELSE 0 END)+
 (CASE WHEN MaDonHangBan IS NOT NULL THEN 1 ELSE 0 END)+
 (CASE WHEN MaPhieuDieuChinh IS NOT NULL THEN 1 ELSE 0 END)+
 (CASE WHEN MaPhieuChuyen IS NOT NULL THEN 1 ELSE 0 END)=1),
 CONSTRAINT CK_Movement_Sign CHECK(
 (LoaiBienDong='PURCHASE_IN' AND SoLuongThayDoi>0 AND MaPhieuNhap IS NOT NULL) OR
 (LoaiBienDong='SALE_OUT' AND SoLuongThayDoi<0 AND MaDonHangBan IS NOT NULL) OR
 (LoaiBienDong='ADJUST_IN' AND SoLuongThayDoi>0 AND MaPhieuDieuChinh IS NOT NULL) OR
 (LoaiBienDong='ADJUST_OUT' AND SoLuongThayDoi<0 AND MaPhieuDieuChinh IS NOT NULL) OR
 (LoaiBienDong='TRANSFER_OUT' AND SoLuongThayDoi<0 AND MaPhieuChuyen IS NOT NULL) OR
 (LoaiBienDong='TRANSFER_IN' AND SoLuongThayDoi>0 AND MaPhieuChuyen IS NOT NULL));
CREATE UNIQUE INDEX UX_Movement_ChuyenLoChieu ON dbo.LichSuBienDongKho(MaPhieuChuyen,MaLo,LoaiBienDong) WHERE MaPhieuChuyen IS NOT NULL;
GO
CREATE VIEW dbo.vw_GiuChoLo AS
 SELECT b.MaKhoNguon AS MaKho,b.MaLo,SUM(CONVERT(BIGINT,b.SoLuong)) AS GiuCho,
 SUM(CASE WHEN h.TrangThai IN('Shipping','Incident') THEN CONVERT(BIGINT,b.SoLuong) ELSE 0 END) AS DangGiao
 FROM dbo.PhanBoLoChuyen b JOIN dbo.PhieuChuyenKho h ON h.MaPhieuChuyen=b.MaPhieuChuyen
 WHERE h.TrangThai IN('Approved','Shipping','Incident') GROUP BY b.MaKhoNguon,b.MaLo;
GO
CREATE OR ALTER VIEW dbo.vw_TonKhoTheoKho AS
 SELECT k.MaKho,k.KyHieuKho,k.TenKho,k.LoaiKho,k.MaCuaHang,p.MaSanPham,p.MaHangHoa,p.TenSanPham,p.MaNhomSanPham,p.DonViTinh,
 COALESCE(t.SoLuong,0) AS TonGhiSo,COALESCE(t.GiuCho,0) AS GiuCho,COALESCE(t.DangGiao,0) AS DangGiao,
 COALESCE(t.SoLuong,0)-COALESCE(t.GiuCho,0) AS KhaDung,COALESCE(t.CoTheXuat,0) AS CoTheXuat,
 c.NguongThap,c.NguongCao,
 CONVERT(BIT,CASE WHEN c.MaSanPham IS NOT NULL AND c.DonViTinh=p.DonViTinh AND NULLIF(LTRIM(RTRIM(p.DonViTinh)),N'') IS NOT NULL THEN 1 ELSE 0 END) AS DaCauHinh
 FROM dbo.Kho k CROSS JOIN dbo.SanPham p
 LEFT JOIN dbo.CauHinhTonKho c ON c.MaKho=k.MaKho AND c.MaSanPham=p.MaSanPham
 OUTER APPLY(SELECT SUM(CONVERT(BIGINT,b.SoLuong)) AS SoLuong,SUM(COALESCE(r.GiuCho,0)) AS GiuCho,SUM(COALESCE(r.DangGiao,0)) AS DangGiao,
 SUM(CASE WHEN d.HanSuDung>=CONVERT(DATE,DATEADD(HOUR,7,SYSUTCDATETIME())) THEN CONVERT(BIGINT,b.SoLuong)-COALESCE(r.GiuCho,0) ELSE 0 END) AS CoTheXuat
 FROM dbo.TonKhoLo b JOIN dbo.LoHang l ON l.MaLo=b.MaLo JOIN dbo.ChiTietPhieuNhap d ON d.MaChiTietPhieuNhap=l.MaChiTietPhieuNhap
 LEFT JOIN dbo.vw_GiuChoLo r ON r.MaKho=b.MaKho AND r.MaLo=b.MaLo
 WHERE b.MaKho=k.MaKho AND l.MaSanPham=p.MaSanPham) t
 WHERE k.DangHoatDong=1 AND p.DangHoatDong=1;
GO

GO
-- ===== 016_ThuTucCapVaNhanHang.sql (consolidated) =====
IF @@TRANCOUNT=0 OR OBJECT_ID(N'dbo.YeuCauCapHang') IS NULL THROW 55200,N'Can goi 015/016 trong transaction.',1;
GO
CREATE OR ALTER PROCEDURE dbo.usp_KiemTraQuyenCapHang
 @MaKho INT,@HanhDong VARCHAR(20),@MaNhanVien INT,@MaTaiKhoan INT=NULL,@AdminCucBo BIT=0
AS
BEGIN
 SET NOCOUNT ON;
 DECLARE @Loai VARCHAR(10),@CuaHang INT,@VaiTro VARCHAR(30),@CuaHangNguoiDung INT,@NhanVienTaiKhoan INT;
 SELECT @Loai=k.LoaiKho,@CuaHang=k.MaCuaHang FROM dbo.Kho k LEFT JOIN dbo.CuaHang c ON c.MaCuaHang=k.MaCuaHang
  WHERE k.MaKho=@MaKho AND k.DangHoatDong=1 AND (k.LoaiKho='Central' OR c.DangHoatDong=1);
 IF @Loai IS NULL OR (@HanhDong='Transfer' AND @Loai<>'Central') OR (@HanhDong IN('Request','Receive') AND @Loai<>'Branch')
  THROW 55201,N'Kho khong hop le.',1;
 SELECT @VaiTro=v.KyHieuVaiTro,@CuaHangNguoiDung=n.MaCuaHang,@NhanVienTaiKhoan=n.MaNhanVien
 FROM dbo.TaiKhoan a JOIN dbo.VaiTro v ON v.MaVaiTro=a.MaVaiTro JOIN dbo.NhanVien n ON n.MaNhanVien=a.MaNhanVien
 WHERE a.MaTaiKhoan=@MaTaiKhoan AND a.DangHoatDong=1 AND n.DangHoatDong=1;
 DECLARE @DuocPhep BIT=0;
 IF (@AdminCucBo=1 AND @MaTaiKhoan IS NULL) OR @VaiTro='Admin' SET @DuocPhep=1;
 ELSE IF @NhanVienTaiKhoan=@MaNhanVien AND (
  (@HanhDong='Request' AND @CuaHangNguoiDung=@CuaHang) OR
  (@HanhDong='Receive' AND @VaiTro='StoreManager' AND @CuaHangNguoiDung=@CuaHang) OR
  (@HanhDong IN('Transfer','Receive') AND EXISTS(SELECT 1 FROM dbo.QuyenKho WHERE MaKho=@MaKho AND MaTaiKhoan=@MaTaiKhoan AND HanhDong=@HanhDong))) SET @DuocPhep=1;
 IF @DuocPhep=0 THROW 55203,N'Khong co quyen thao tac kho.',1;
 IF NOT EXISTS(SELECT 1 FROM dbo.NhanVien WHERE MaNhanVien=@MaNhanVien AND DangHoatDong=1 AND (@Loai='Central' OR MaCuaHang=@CuaHang))
  THROW 55202,N'Chon nhan vien thuc te tai kho/chi nhanh.',1;
END;
GO
CREATE OR ALTER PROCEDURE dbo.usp_ThaoTacPhieuChuyenKho
 @MaPhieuChuyen INT,@HanhDong VARCHAR(20),@PhienBan BINARY(8),@Khoa VARCHAR(24),@MaNhanVien INT,
 @DuLieu NVARCHAR(MAX)=N'[]',@LyDo NVARCHAR(1000)=N'',@BangChung NVARCHAR(1000)=N'',@MaTaiKhoan INT=NULL,@AdminCucBo BIT=0
AS
BEGIN
 SET NOCOUNT ON; SET XACT_ABORT ON;
 BEGIN TRY
  BEGIN TRANSACTION;
  DECLARE @Hash VARBINARY(32)=HASHBYTES('SHA2_256',CONCAT('Transfer|',@MaPhieuChuyen,'|',@HanhDong,'|',CONVERT(VARCHAR(16),@PhienBan,2),'|',@MaNhanVien,'|',COALESCE(@MaTaiKhoan,0),'|',@DuLieu,'|',@LyDo,'|',@BangChung)),@DaXuLy BIT,@Id INT=@MaPhieuChuyen;
  EXEC dbo.usp_BatDauCapHang @Khoa,@Hash,@Id OUTPUT,@DaXuLy OUTPUT;
  DECLARE @Nguon INT,@Dich INT,@YeuCau INT,@TrangThai VARCHAR(15),@Version BINARY(8),@CuaHang INT;
  SELECT @Nguon=MaKhoNguon,@Dich=MaKhoDich,@YeuCau=MaYeuCau,@TrangThai=TrangThai,@Version=PhienBan
   FROM dbo.PhieuChuyenKho WITH(UPDLOCK,HOLDLOCK) WHERE MaPhieuChuyen=@MaPhieuChuyen;
  IF @Nguon IS NULL THROW 55207,N'Khong tim thay phieu chuyen.',1;
  DECLARE @KhoQuyen INT=CASE WHEN @HanhDong IN('Receive','Incident') THEN @Dich ELSE @Nguon END;
  DECLARE @Quyen VARCHAR(20)=CASE WHEN @HanhDong IN('Receive','Incident') THEN 'Receive' ELSE 'Transfer' END;
  EXEC dbo.usp_KiemTraQuyenCapHang @KhoQuyen,@Quyen,@MaNhanVien,@MaTaiKhoan,@AdminCucBo;
  IF @DaXuLy=1 BEGIN COMMIT; RETURN; END;
  IF @PhienBan IS NULL OR @Version<>@PhienBan THROW 55206,N'Phieu chuyen da thay doi.',1;
  IF @HanhDong='Approve' AND @TrangThai='Draft'
  BEGIN
   IF NOT EXISTS(SELECT 1 FROM dbo.YeuCauCapHang WHERE MaYeuCau=@YeuCau AND TrangThai='Submitted') THROW 55206,N'Yeu cau khong con cho duyet.',1;
   IF NOT EXISTS(SELECT 1 FROM dbo.Kho k JOIN dbo.CuaHang c ON c.MaCuaHang=k.MaCuaHang WHERE k.MaKho=@Dich AND k.LoaiKho='Branch' AND k.DangHoatDong=1 AND c.DangHoatDong=1) THROW 55201,N'Kho dich khong hoat dong.',1;
   IF EXISTS(SELECT 1 FROM dbo.ChiTietYeuCauCapHang d JOIN dbo.SanPham p ON p.MaSanPham=d.MaSanPham WHERE d.MaYeuCau=@YeuCau AND (p.DangHoatDong=0 OR NULLIF(LTRIM(RTRIM(p.DonViTinh)),N'') IS NULL OR p.DonViTinh<>d.DonViTinh)) THROW 55204,N'San pham/don vi da thay doi.',1;
   DECLARE @Dong INT,@SanPham INT,@Can INT,@Lo INT,@Co INT,@Lay INT,@Lock INT,@Resource NVARCHAR(255);
   DECLARE cap CURSOR LOCAL FAST_FORWARD FOR SELECT MaDongYeuCau,MaSanPham,SoLuong FROM dbo.ChiTietYeuCauCapHang WHERE MaYeuCau=@YeuCau ORDER BY MaSanPham;
   OPEN cap; FETCH NEXT FROM cap INTO @Dong,@SanPham,@Can;
   WHILE @@FETCH_STATUS=0
   BEGIN
    SET @Resource=CONCAT('Stock:',@Nguon,':',@SanPham);
    EXEC @Lock=sys.sp_getapplock @Resource=@Resource,@LockMode='Exclusive',@LockOwner='Transaction',@LockTimeout=5000;
    IF @Lock<0 THROW 55109,N'Kho dang duoc cap nhat.',1;
    WHILE @Can>0
    BEGIN
     SET @Lo=NULL;
     SELECT TOP(1) @Lo=t.MaLo,@Co=CONVERT(INT,CONVERT(BIGINT,t.SoLuong)-COALESCE(r.GiuCho,0))
      FROM dbo.TonKhoLo t WITH(UPDLOCK,HOLDLOCK) JOIN dbo.LoHang l ON l.MaLo=t.MaLo
      JOIN dbo.ChiTietPhieuNhap d ON d.MaChiTietPhieuNhap=l.MaChiTietPhieuNhap
      LEFT JOIN dbo.vw_GiuChoLo r ON r.MaKho=t.MaKho AND r.MaLo=t.MaLo
      WHERE t.MaKho=@Nguon AND l.MaSanPham=@SanPham AND CONVERT(BIGINT,t.SoLuong)>COALESCE(r.GiuCho,0)
       AND d.HanSuDung>=CONVERT(DATE,DATEADD(HOUR,7,SYSUTCDATETIME()))
       AND NOT EXISTS(SELECT 1 FROM dbo.PhanBoLoChuyen a WHERE a.MaPhieuChuyen=@MaPhieuChuyen AND a.MaLo=t.MaLo)
      ORDER BY d.HanSuDung,t.MaLo;
     IF @Lo IS NULL THROW 55208,N'Khong du ton kha dung con han de giu cho toan bo yeu cau.',1;
     SET @Lay=CASE WHEN @Co<@Can THEN @Co ELSE @Can END;
     INSERT dbo.PhanBoLoChuyen(MaPhieuChuyen,MaYeuCau,MaDongYeuCau,MaKhoNguon,MaSanPham,MaLo,SoLuong)
      VALUES(@MaPhieuChuyen,@YeuCau,@Dong,@Nguon,@SanPham,@Lo,@Lay);
     IF (SELECT COUNT(*) FROM dbo.PhanBoLoChuyen WHERE MaPhieuChuyen=@MaPhieuChuyen)>500 THROW 55204,N'Phieu vuot 500 phan bo lo. Can tach yeu cau.',1;
     SET @Can=@Can-@Lay;
    END;
    FETCH NEXT FROM cap INTO @Dong,@SanPham,@Can;
   END;
   CLOSE cap; DEALLOCATE cap;
   IF NOT EXISTS(SELECT 1 FROM dbo.PhanBoLoChuyen WHERE MaPhieuChuyen=@MaPhieuChuyen) THROW 55204,N'Phieu chua co san pham.',1;
   UPDATE dbo.PhieuChuyenKho SET TrangThai='Approved' WHERE MaPhieuChuyen=@MaPhieuChuyen;
   UPDATE dbo.YeuCauCapHang SET TrangThai='Approved' WHERE MaYeuCau=@YeuCau;
  END
  ELSE IF @HanhDong='Dispatch' AND @TrangThai='Approved'
  BEGIN
   IF EXISTS(SELECT 1 FROM dbo.PhanBoLoChuyen b JOIN dbo.LoHang l ON l.MaLo=b.MaLo JOIN dbo.ChiTietPhieuNhap d ON d.MaChiTietPhieuNhap=l.MaChiTietPhieuNhap
    WHERE b.MaPhieuChuyen=@MaPhieuChuyen AND d.HanSuDung<CONVERT(DATE,DATEADD(HOUR,7,SYSUTCDATETIME()))) THROW 55209,N'Lo da het han. Can xu ly truoc khi giao.',1;
   UPDATE dbo.PhieuChuyenKho SET TrangThai='Shipping',NgayGiao=SYSUTCDATETIME() WHERE MaPhieuChuyen=@MaPhieuChuyen;
  END
  ELSE IF @HanhDong='Cancel' AND @TrangThai IN('Draft','Approved') AND LEN(LTRIM(RTRIM(@LyDo)))>0
  BEGIN
   UPDATE dbo.PhieuChuyenKho SET TrangThai='Cancelled' WHERE MaPhieuChuyen=@MaPhieuChuyen;
   UPDATE dbo.YeuCauCapHang SET TrangThai='Cancelled' WHERE MaYeuCau=@YeuCau;
  END
  ELSE IF @HanhDong IN('Receive','Incident') AND @TrangThai='Shipping'
  BEGIN
   IF ISJSON(@DuLieu)<>1 THROW 55204,N'Du lieu kiem nhan khong hop le.',1;
   DECLARE @ThucNhan TABLE(MaLo INT PRIMARY KEY,MaSanPham INT,SoLuong INT,SoLuongHong INT);
   INSERT @ThucNhan SELECT lotId,productId,quantity,damagedQuantity FROM OPENJSON(@DuLieu) WITH(lotId INT,productId INT,quantity INT,damagedQuantity INT);
   IF (SELECT COUNT(*) FROM @ThucNhan) NOT BETWEEN 1 AND 500 OR EXISTS(SELECT 1 FROM @ThucNhan WHERE MaSanPham IS NULL OR SoLuong IS NULL OR SoLuong<0 OR SoLuongHong IS NULL OR SoLuongHong<0 OR SoLuongHong>SoLuong) THROW 55204,N'So luong kiem nhan khong hop le.',1;
   IF @HanhDong='Incident'
   BEGIN
    IF LEN(LTRIM(RTRIM(@LyDo)))=0 THROW 55204,N'Can mo ta su co.',1;
    INSERT dbo.SuCoNhanHang(MaPhieuChuyen,MoTa,DuLieuKiemNhan,BangChung) VALUES(@MaPhieuChuyen,@LyDo,@DuLieu,@BangChung);
    UPDATE dbo.PhieuChuyenKho SET TrangThai='Incident' WHERE MaPhieuChuyen=@MaPhieuChuyen;
   END
   ELSE
   BEGIN
    IF EXISTS(SELECT 1 FROM dbo.SuCoNhanHang WHERE MaPhieuChuyen=@MaPhieuChuyen AND DaXuLy=0) THROW 55209,N'Con su co chua xu ly.',1;
    IF EXISTS(SELECT 1 FROM dbo.PhanBoLoChuyen b FULL OUTER JOIN @ThucNhan n ON n.MaLo=b.MaLo AND b.MaPhieuChuyen=@MaPhieuChuyen
      WHERE (b.MaPhieuChuyen=@MaPhieuChuyen OR n.MaLo IS NOT NULL) AND
       (b.MaPhieuChuyen IS NULL OR b.MaPhieuChuyen<>@MaPhieuChuyen OR n.MaLo IS NULL OR b.MaSanPham<>n.MaSanPham OR b.SoLuong<>n.SoLuong OR n.SoLuongHong<>0))
     THROW 55209,N'Hang thuc nhan chua khop toan bo phan bo. Hay ghi su co.',1;
    IF EXISTS(SELECT 1 FROM dbo.PhanBoLoChuyen b JOIN dbo.LoHang l ON l.MaLo=b.MaLo JOIN dbo.ChiTietPhieuNhap d ON d.MaChiTietPhieuNhap=l.MaChiTietPhieuNhap JOIN dbo.SanPham p ON p.MaSanPham=b.MaSanPham
      JOIN dbo.ChiTietYeuCauCapHang y ON y.MaDongYeuCau=b.MaDongYeuCau WHERE b.MaPhieuChuyen=@MaPhieuChuyen AND
      (d.HanSuDung IS NULL OR d.HanSuDung<CONVERT(DATE,DATEADD(HOUR,7,SYSUTCDATETIME())) OR p.DangHoatDong=0 OR NULLIF(LTRIM(RTRIM(p.DonViTinh)),N'') IS NULL OR p.DonViTinh<>y.DonViTinh OR p.DonViTinh<>d.DonViTinhSnapshot)) THROW 55209,N'Lo/san pham/don vi chua du dieu kien nhan. Hay ghi su co.',1;
    SELECT @CuaHang=MaCuaHang FROM dbo.Kho WHERE MaKho=@Dich AND LoaiKho='Branch' AND DangHoatDong=1;
    IF @CuaHang IS NULL THROW 55201,N'Kho dich khong hoat dong.',1;
    DECLARE @KhoLock INT,@SpLock INT;
    DECLARE khoa CURSOR LOCAL FAST_FORWARD FOR SELECT k.MaKho,d.MaSanPham FROM dbo.Kho k CROSS JOIN dbo.ChiTietYeuCauCapHang d WHERE k.MaKho IN(@Nguon,@Dich) AND d.MaYeuCau=@YeuCau ORDER BY k.MaKho,d.MaSanPham;
    OPEN khoa; FETCH NEXT FROM khoa INTO @KhoLock,@SpLock;
    WHILE @@FETCH_STATUS=0
    BEGIN
     SET @Resource=CONCAT('Stock:',@KhoLock,':',@SpLock);
     EXEC @Lock=sys.sp_getapplock @Resource=@Resource,@LockMode='Exclusive',@LockOwner='Transaction',@LockTimeout=5000;
     IF @Lock<0 THROW 55109,N'Kho dang duoc cap nhat.',1;
     FETCH NEXT FROM khoa INTO @KhoLock,@SpLock;
    END;
    CLOSE khoa; DEALLOCATE khoa;
    IF EXISTS(SELECT 1 FROM dbo.PhanBoLoChuyen b JOIN dbo.TonKhoLo t WITH(UPDLOCK,HOLDLOCK) ON t.MaKho=b.MaKhoNguon AND t.MaLo=b.MaLo JOIN dbo.vw_GiuChoLo r ON r.MaKho=t.MaKho AND r.MaLo=t.MaLo WHERE b.MaPhieuChuyen=@MaPhieuChuyen AND (t.SoLuong<r.GiuCho OR t.SoLuong<b.SoLuong)) THROW 55208,N'Ton/giu cho khong nhat quan.',1;
    IF EXISTS(SELECT 1 FROM dbo.ChiTietYeuCauCapHang d JOIN dbo.vw_TonKhoTheoKho t ON t.MaSanPham=d.MaSanPham AND t.MaKho=@Dich WHERE d.MaYeuCau=@YeuCau AND t.TonGhiSo+d.SoLuong>2147483647) THROW 55204,N'Ton dich vuot gioi han so luong.',1;
    DECLARE @TonNguon INT,@TonDich INT;
    DECLARE nhan CURSOR LOCAL FAST_FORWARD FOR SELECT MaLo,MaSanPham,SoLuong FROM dbo.PhanBoLoChuyen WHERE MaPhieuChuyen=@MaPhieuChuyen ORDER BY MaSanPham,MaLo;
    OPEN nhan; FETCH NEXT FROM nhan INTO @Lo,@SanPham,@Lay;
    WHILE @@FETCH_STATUS=0
    BEGIN
     SELECT @TonNguon=SoLuong FROM dbo.TonKhoLo WITH(UPDLOCK,HOLDLOCK) WHERE MaKho=@Nguon AND MaLo=@Lo;
     SET @TonDich=NULL;
     SELECT @TonDich=SoLuong FROM dbo.TonKhoLo WITH(UPDLOCK,HOLDLOCK) WHERE MaKho=@Dich AND MaLo=@Lo;
     UPDATE dbo.TonKhoLo SET SoLuong=SoLuong-@Lay,NgayCapNhat=SYSUTCDATETIME() WHERE MaKho=@Nguon AND MaLo=@Lo;
     IF @TonDich IS NULL
     BEGIN
      SET @TonDich=0;
      INSERT dbo.TonKhoLo(MaKho,MaLo,SoLuong) VALUES(@Dich,@Lo,@Lay);
     END
     ELSE UPDATE dbo.TonKhoLo SET SoLuong=SoLuong+@Lay,NgayCapNhat=SYSUTCDATETIME() WHERE MaKho=@Dich AND MaLo=@Lo;
     INSERT dbo.LichSuBienDongKho(MaKho,MaLo,MaCuaHang,MaSanPham,MaNhanVien,LoaiBienDong,SoLuongThayDoi,TonSauBienDong,MaPhieuChuyen)
      VALUES(@Nguon,@Lo,NULL,@SanPham,@MaNhanVien,'TRANSFER_OUT',-@Lay,@TonNguon-@Lay,@MaPhieuChuyen),
            (@Dich,@Lo,@CuaHang,@SanPham,@MaNhanVien,'TRANSFER_IN',@Lay,@TonDich+@Lay,@MaPhieuChuyen);
     FETCH NEXT FROM nhan INTO @Lo,@SanPham,@Lay;
    END;
    CLOSE nhan; DEALLOCATE nhan;
    IF (SELECT COALESCE(SUM(CONVERT(BIGINT,SoLuongThayDoi)),0) FROM dbo.LichSuBienDongKho WHERE MaPhieuChuyen=@MaPhieuChuyen)<>0 THROW 55209,N'Chenh lech bien dong chuyen noi bo.',1;
    UPDATE dbo.PhieuChuyenKho SET TrangThai='Received',NgayNhan=SYSUTCDATETIME(),MaNhanVienNhan=@MaNhanVien WHERE MaPhieuChuyen=@MaPhieuChuyen;
    UPDATE dbo.YeuCauCapHang SET TrangThai='Fulfilled' WHERE MaYeuCau=@YeuCau;
   END;
  END
  ELSE IF @HanhDong='Resolve' AND @TrangThai='Incident' AND LEN(LTRIM(RTRIM(@LyDo)))>0
  BEGIN
   UPDATE dbo.SuCoNhanHang SET DaXuLy=1,KetQuaXuLy=@LyDo,BangChungXuLy=@BangChung,NgayXuLy=SYSUTCDATETIME() WHERE MaPhieuChuyen=@MaPhieuChuyen AND DaXuLy=0;
   UPDATE dbo.PhieuChuyenKho SET TrangThai='Shipping' WHERE MaPhieuChuyen=@MaPhieuChuyen;
  END
  ELSE THROW 55206,N'Trang thai/ly do khong cho phep thao tac nay.',1;
  DECLARE @Moi VARCHAR(15)=(SELECT TrangThai FROM dbo.PhieuChuyenKho WHERE MaPhieuChuyen=@MaPhieuChuyen);
  DECLARE @Audit NVARCHAR(2000)=LEFT(CONCAT(@TrangThai,N' -> ',@Moi,N' ',@LyDo,N' ',@BangChung),2000);
  EXEC dbo.usp_KetThucCapHang @Khoa,@Hash,@MaPhieuChuyen,'Transfer',@HanhDong,@MaNhanVien,@MaTaiKhoan,@AdminCucBo,@Audit;
  COMMIT;
 END TRY
 BEGIN CATCH
  IF @@TRANCOUNT>0 ROLLBACK; THROW;
 END CATCH
END;
GO
CREATE OR ALTER PROCEDURE dbo.usp_BatDauCapHang
 @Khoa VARCHAR(24),@Hash VARBINARY(32),@MaChungTu INT OUTPUT,@DaXuLy BIT OUTPUT
AS
BEGIN
 SET NOCOUNT ON;
 IF @@TRANCOUNT=0 OR LEN(@Khoa)<>24 OR @Khoa IS NULL THROW 55204,N'Thieu khoa thao tac.',1;
 DECLARE @Lock INT;
 EXEC @Lock=sys.sp_getapplock @Resource='CapHang:Workflow',@LockMode='Exclusive',@LockOwner='Transaction',@LockTimeout=5000;
 IF @Lock<0 THROW 55109,N'Co thao tac dong thoi, vui long thu lai.',1;
 SET @DaXuLy=0;
 DECLARE @HashCu VARBINARY(32);
 SELECT @HashCu=HashDuLieu,@MaChungTu=MaChungTu FROM dbo.KhoaThaoTacKho WITH(UPDLOCK,HOLDLOCK) WHERE Khoa=@Khoa;
 IF @HashCu IS NOT NULL
 BEGIN
  IF @HashCu<>@Hash THROW 55205,N'Khoa thao tac da dung voi noi dung khac.',1;
  SET @DaXuLy=1;
 END;
END;
GO
CREATE OR ALTER PROCEDURE dbo.usp_KetThucCapHang
 @Khoa VARCHAR(24),@Hash VARBINARY(32),@MaChungTu INT,@DoiTuong VARCHAR(20),@HanhDong VARCHAR(20),
 @MaNhanVien INT,@MaTaiKhoan INT=NULL,@AdminCucBo BIT=0,@GhiChu NVARCHAR(2000)=NULL
AS
BEGIN
 SET NOCOUNT ON;
 INSERT dbo.KhoaThaoTacKho(Khoa,HashDuLieu,MaChungTu,DoiTuong,HanhDong) VALUES(@Khoa,@Hash,@MaChungTu,@DoiTuong,@HanhDong);
 INSERT dbo.NhatKyKho(LoaiDoiTuong,MaDoiTuong,HanhDong,MaTaiKhoan,MaNhanVien,LoaiTacNhan,DuLieu)
 VALUES(@DoiTuong,@MaChungTu,@HanhDong,@MaTaiKhoan,@MaNhanVien,CASE WHEN @AdminCucBo=1 THEN 'LocalAdmin' ELSE 'Account' END,@GhiChu);
END;
GO
CREATE OR ALTER PROCEDURE dbo.usp_LuuYeuCauCapHang
 @MaKhoDich INT,@MaNhanVien INT,@DuLieu NVARCHAR(MAX),@GhiChu NVARCHAR(500),@Khoa VARCHAR(24),
 @MaYeuCau INT=NULL,@PhienBan BINARY(8)=NULL,@MaTaiKhoan INT=NULL,@AdminCucBo BIT=0
AS
BEGIN
 SET NOCOUNT ON; SET XACT_ABORT ON;
 BEGIN TRY
  BEGIN TRANSACTION;
  EXEC dbo.usp_KiemTraQuyenCapHang @MaKhoDich,'Request',@MaNhanVien,@MaTaiKhoan,@AdminCucBo;
  DECLARE @Hash VARBINARY(32)=HASHBYTES('SHA2_256',CONCAT('RequestSave|',COALESCE(@MaYeuCau,0),'|',@MaKhoDich,'|',@MaNhanVien,'|',COALESCE(@MaTaiKhoan,0),'|',@GhiChu,'|',@DuLieu,'|',CONVERT(VARCHAR(16),@PhienBan,2))),@DaXuLy BIT;
  DECLARE @Id INT=@MaYeuCau;
  EXEC dbo.usp_BatDauCapHang @Khoa,@Hash,@Id OUTPUT,@DaXuLy OUTPUT;
  IF @DaXuLy=1 BEGIN COMMIT; SELECT @Id AS id; RETURN; END;
  DECLARE @Dong TABLE(MaSanPham INT PRIMARY KEY,SoLuong INT);
  IF ISJSON(@DuLieu)<>1 THROW 55204,N'Du lieu yeu cau khong hop le.',1;
  INSERT @Dong SELECT productId,quantity FROM OPENJSON(@DuLieu) WITH(productId INT,quantity INT);
  IF (SELECT COUNT(*) FROM @Dong) NOT BETWEEN 1 AND 50 OR EXISTS(SELECT 1 FROM @Dong d LEFT JOIN dbo.SanPham p ON p.MaSanPham=d.MaSanPham
   WHERE p.MaSanPham IS NULL OR p.DangHoatDong=0 OR NULLIF(LTRIM(RTRIM(p.DonViTinh)),N'') IS NULL OR d.SoLuong IS NULL OR d.SoLuong NOT BETWEEN 1 AND 1000000)
   THROW 55204,N'San pham/so luong/don vi chua hop le.',1;
  IF @MaYeuCau IS NULL
  BEGIN
   INSERT dbo.YeuCauCapHang(SoYeuCau,MaKhoDich,MaNhanVien,GhiChu) VALUES(CONCAT('YC_',@Khoa),@MaKhoDich,@MaNhanVien,@GhiChu);
   SET @MaYeuCau=SCOPE_IDENTITY();
  END
  ELSE
  BEGIN
   IF NOT EXISTS(SELECT 1 FROM dbo.YeuCauCapHang WITH(UPDLOCK,HOLDLOCK) WHERE MaYeuCau=@MaYeuCau AND MaKhoDich=@MaKhoDich AND TrangThai='Draft' AND PhienBan=@PhienBan)
    THROW 55206,N'Yeu cau da thay doi hoac da gui.',1;
   IF @AdminCucBo=0 AND NOT EXISTS(SELECT 1 FROM dbo.YeuCauCapHang h JOIN dbo.TaiKhoan a ON a.MaTaiKhoan=@MaTaiKhoan JOIN dbo.VaiTro v ON v.MaVaiTro=a.MaVaiTro
    WHERE h.MaYeuCau=@MaYeuCau AND (v.KyHieuVaiTro IN('Admin','StoreManager') OR h.MaNhanVien=@MaNhanVien)) THROW 55203,N'Chi sua yeu cau do minh lap.',1;
   UPDATE dbo.YeuCauCapHang SET GhiChu=@GhiChu WHERE MaYeuCau=@MaYeuCau;
   DELETE dbo.ChiTietYeuCauCapHang WHERE MaYeuCau=@MaYeuCau;
  END;
  INSERT dbo.ChiTietYeuCauCapHang(MaYeuCau,MaSanPham,SoLuong,DonViTinh)
   SELECT @MaYeuCau,d.MaSanPham,d.SoLuong,p.DonViTinh FROM @Dong d JOIN dbo.SanPham p ON p.MaSanPham=d.MaSanPham;
  UPDATE dbo.YeuCauCapHang SET GhiChu=@GhiChu WHERE MaYeuCau=@MaYeuCau;
  EXEC dbo.usp_KetThucCapHang @Khoa,@Hash,@MaYeuCau,'StockRequest','Save',@MaNhanVien,@MaTaiKhoan,@AdminCucBo,@GhiChu;
  COMMIT; SELECT @MaYeuCau AS id;
 END TRY
 BEGIN CATCH
  IF @@TRANCOUNT>0 ROLLBACK; THROW;
 END CATCH
END;
GO
CREATE OR ALTER PROCEDURE dbo.usp_ThaoTacYeuCauCapHang
 @MaYeuCau INT,@HanhDong VARCHAR(20),@PhienBan BINARY(8),@Khoa VARCHAR(24),@MaNhanVien INT,
 @LyDo NVARCHAR(1000)=N'',@MaTaiKhoan INT=NULL,@AdminCucBo BIT=0
AS
BEGIN
 SET NOCOUNT ON; SET XACT_ABORT ON;
 BEGIN TRY
  BEGIN TRANSACTION;
  DECLARE @Hash VARBINARY(32)=HASHBYTES('SHA2_256',CONCAT('Request|',@MaYeuCau,'|',@HanhDong,'|',CONVERT(VARCHAR(16),@PhienBan,2),'|',@MaNhanVien,'|',COALESCE(@MaTaiKhoan,0),'|',@LyDo)),@DaXuLy BIT,@Id INT=@MaYeuCau;
  EXEC dbo.usp_BatDauCapHang @Khoa,@Hash,@Id OUTPUT,@DaXuLy OUTPUT;
  DECLARE @Kho INT,@TrangThai VARCHAR(15),@Version BINARY(8),@NguoiLap INT,@KhoTong INT;
  SELECT @Kho=MaKhoDich,@TrangThai=TrangThai,@Version=PhienBan,@NguoiLap=MaNhanVien FROM dbo.YeuCauCapHang WITH(UPDLOCK,HOLDLOCK) WHERE MaYeuCau=@MaYeuCau;
  IF @Kho IS NULL THROW 55207,N'Khong tim thay yeu cau.',1;
  IF @HanhDong='Reject'
  BEGIN
   SELECT @KhoTong=MaKho FROM dbo.Kho WHERE LoaiKho='Central';
   EXEC dbo.usp_KiemTraQuyenCapHang @KhoTong,'Transfer',@MaNhanVien,@MaTaiKhoan,@AdminCucBo;
  END
  ELSE
  BEGIN
   EXEC dbo.usp_KiemTraQuyenCapHang @Kho,'Request',@MaNhanVien,@MaTaiKhoan,@AdminCucBo;
   IF @AdminCucBo=0 AND @NguoiLap<>@MaNhanVien AND NOT EXISTS(SELECT 1 FROM dbo.TaiKhoan a JOIN dbo.VaiTro v ON v.MaVaiTro=a.MaVaiTro WHERE a.MaTaiKhoan=@MaTaiKhoan AND v.KyHieuVaiTro IN('Admin','StoreManager')) THROW 55203,N'Chi thao tac yeu cau do minh lap.',1;
  END;
  IF @DaXuLy=1 BEGIN COMMIT; RETURN; END;
  IF @PhienBan IS NULL OR @Version<>@PhienBan THROW 55206,N'Yeu cau da thay doi.',1;
  IF @HanhDong='Submit' AND @TrangThai='Draft'
  BEGIN
   IF NOT EXISTS(SELECT 1 FROM dbo.ChiTietYeuCauCapHang WHERE MaYeuCau=@MaYeuCau) OR EXISTS(SELECT 1 FROM dbo.ChiTietYeuCauCapHang d JOIN dbo.SanPham p ON p.MaSanPham=d.MaSanPham WHERE d.MaYeuCau=@MaYeuCau AND (p.DangHoatDong=0 OR NULLIF(LTRIM(RTRIM(p.DonViTinh)),N'') IS NULL OR p.DonViTinh<>d.DonViTinh)) THROW 55204,N'San pham/so luong/don vi chua hop le.',1;
   UPDATE dbo.YeuCauCapHang SET TrangThai='Submitted' WHERE MaYeuCau=@MaYeuCau;
  END
  ELSE IF @HanhDong='Reject' AND @TrangThai='Submitted' AND NOT EXISTS(SELECT 1 FROM dbo.PhieuChuyenKho WHERE MaYeuCau=@MaYeuCau) AND LEN(LTRIM(RTRIM(@LyDo)))>0
   UPDATE dbo.YeuCauCapHang SET TrangThai='Rejected' WHERE MaYeuCau=@MaYeuCau;
  ELSE IF @HanhDong='Cancel' AND @TrangThai IN('Draft','Submitted') AND NOT EXISTS(SELECT 1 FROM dbo.PhieuChuyenKho WHERE MaYeuCau=@MaYeuCau) AND LEN(LTRIM(RTRIM(@LyDo)))>0
   UPDATE dbo.YeuCauCapHang SET TrangThai='Cancelled' WHERE MaYeuCau=@MaYeuCau;
  ELSE THROW 55206,N'Trang thai/ly do khong cho phep thao tac nay.',1;
  DECLARE @Audit NVARCHAR(2000)=CONCAT(@TrangThai,N' -> ',(SELECT TrangThai FROM dbo.YeuCauCapHang WHERE MaYeuCau=@MaYeuCau),N' ',@LyDo);
  EXEC dbo.usp_KetThucCapHang @Khoa,@Hash,@MaYeuCau,'StockRequest',@HanhDong,@MaNhanVien,@MaTaiKhoan,@AdminCucBo,@Audit;
  COMMIT;
 END TRY
 BEGIN CATCH
  IF @@TRANCOUNT>0 ROLLBACK; THROW;
 END CATCH
END;
GO
CREATE OR ALTER PROCEDURE dbo.usp_TaoPhieuChuyenKho
 @MaYeuCau INT,@PhienBan BINARY(8),@Khoa VARCHAR(24),@MaNhanVien INT,@MaTaiKhoan INT=NULL,@AdminCucBo BIT=0
AS
BEGIN
 SET NOCOUNT ON; SET XACT_ABORT ON;
 BEGIN TRY
  BEGIN TRANSACTION;
  DECLARE @KhoNguon INT=(SELECT MaKho FROM dbo.Kho WHERE LoaiKho='Central');
  EXEC dbo.usp_KiemTraQuyenCapHang @KhoNguon,'Transfer',@MaNhanVien,@MaTaiKhoan,@AdminCucBo;
  DECLARE @Hash VARBINARY(32)=HASHBYTES('SHA2_256',CONCAT('TransferCreate|',@MaYeuCau,'|',CONVERT(VARCHAR(16),@PhienBan,2),'|',@MaNhanVien,'|',COALESCE(@MaTaiKhoan,0))),@DaXuLy BIT,@Id INT;
  EXEC dbo.usp_BatDauCapHang @Khoa,@Hash,@Id OUTPUT,@DaXuLy OUTPUT;
  IF @DaXuLy=1 BEGIN COMMIT; SELECT @Id AS id; RETURN; END;
  DECLARE @Dich INT;
  SELECT @Dich=MaKhoDich FROM dbo.YeuCauCapHang WITH(UPDLOCK,HOLDLOCK) WHERE MaYeuCau=@MaYeuCau AND TrangThai='Submitted' AND PhienBan=@PhienBan;
  IF @Dich IS NULL OR EXISTS(SELECT 1 FROM dbo.PhieuChuyenKho WHERE MaYeuCau=@MaYeuCau) THROW 55206,N'Yeu cau da thay doi hoac da co phieu chuyen.',1;
  IF NOT EXISTS(SELECT 1 FROM dbo.Kho k JOIN dbo.CuaHang c ON c.MaCuaHang=k.MaCuaHang WHERE k.MaKho=@Dich AND k.LoaiKho='Branch' AND k.DangHoatDong=1 AND c.DangHoatDong=1) THROW 55201,N'Kho dich khong hop le.',1;
  INSERT dbo.PhieuChuyenKho(SoPhieuChuyen,MaYeuCau,MaKhoNguon,MaKhoDich,MaNhanVien) VALUES(CONCAT('CK_',@Khoa),@MaYeuCau,@KhoNguon,@Dich,@MaNhanVien);
  SET @Id=SCOPE_IDENTITY();
  EXEC dbo.usp_KetThucCapHang @Khoa,@Hash,@Id,'Transfer','Create',@MaNhanVien,@MaTaiKhoan,@AdminCucBo;
  COMMIT; SELECT @Id AS id;
 END TRY
 BEGIN CATCH
  IF @@TRANCOUNT>0 ROLLBACK; THROW;
 END CATCH
END;
GO
GRANT SELECT ON dbo.YeuCauCapHang TO salesbi_runtime;
GRANT SELECT ON dbo.ChiTietYeuCauCapHang TO salesbi_runtime;
GRANT SELECT ON dbo.PhieuChuyenKho TO salesbi_runtime;
GRANT SELECT ON dbo.PhanBoLoChuyen TO salesbi_runtime;
GRANT SELECT ON dbo.SuCoNhanHang TO salesbi_runtime;
GRANT SELECT ON dbo.NhatKyKho TO salesbi_runtime;
GRANT SELECT ON dbo.vw_GiuChoLo TO salesbi_runtime;
GRANT EXECUTE ON dbo.usp_LuuYeuCauCapHang TO salesbi_runtime;
GRANT EXECUTE ON dbo.usp_ThaoTacYeuCauCapHang TO salesbi_runtime;
GRANT EXECUTE ON dbo.usp_TaoPhieuChuyenKho TO salesbi_runtime;
GRANT EXECUTE ON dbo.usp_ThaoTacPhieuChuyenKho TO salesbi_runtime;
DENY INSERT,UPDATE,DELETE ON dbo.YeuCauCapHang TO salesbi_runtime;
DENY INSERT,UPDATE,DELETE ON dbo.ChiTietYeuCauCapHang TO salesbi_runtime;
DENY INSERT,UPDATE,DELETE ON dbo.PhieuChuyenKho TO salesbi_runtime;
DENY INSERT,UPDATE,DELETE ON dbo.PhanBoLoChuyen TO salesbi_runtime;
DENY INSERT,UPDATE,DELETE ON dbo.SuCoNhanHang TO salesbi_runtime;
DENY INSERT,UPDATE,DELETE ON dbo.KhoaThaoTacKho TO salesbi_runtime;
GO

GO
-- ===== 021_CapQuyenQuanLySanPham.sql (consolidated) =====
-- Permission-only proposal. No schema or data changes. Main execution needs approval.
IF @@TRANCOUNT=0 THROW 55700,N'Can transaction cap quyen.',1;
IF DB_NAME()<>N'QuanLyBanHangBI' AND DB_NAME() NOT LIKE N'SalesBI_WarehouseTest[_]%' THROW 55700,N'Sai database dich.',1;
IF DATABASE_PRINCIPAL_ID('salesbi_runtime') IS NULL THROW 55700,N'Chua co runtime user.',1;
GRANT INSERT,DELETE ON dbo.SanPham TO salesbi_runtime;
GRANT UPDATE ON dbo.SanPham(MaHangHoa,TenSanPham,MaNhomSanPham,ThuongHieu,DonViTinh,DungTich,QuyCach,MaThamChieuNguon,NguonThamKhao,GhiChu,GiaBan,DangHoatDong,NguongNhapLai) TO salesbi_runtime;
-- Read current FK dependencies, including legacy/adjustment/movement records,
-- to reject unsafe identity changes and deletes. No write grants on these tables.
GRANT SELECT ON dbo.TonKho_TruocKhoLo TO salesbi_runtime;
GRANT SELECT ON dbo.ChiTietDieuChinhKho TO salesbi_runtime;
GRANT SELECT ON dbo.LichSuBienDongKho TO salesbi_runtime;

GO
-- ===== 022_QuyTrinhCapHangHaiCap.sql (consolidated) =====
-- DESIGN CANDIDATE ONLY: not run on main or test without approval.
-- Additive storage foundation. Does NOT activate v2 or grant/replace procedures.
-- Deploy only with the reviewed backend/procedure cutover package, not alone.
IF @@TRANCOUNT=0 THROW 55800,N'Can transaction va phe duyet trien khai.',1;
IF DB_NAME()<>N'QuanLyBanHangBI' AND DB_NAME() NOT LIKE N'SalesBI_WarehouseTest[_]%' THROW 55800,N'Sai database dich.',1;
IF OBJECT_ID('dbo.PhanBoLoChuyen','U') IS NULL OR OBJECT_ID('dbo.KhoaThaoTacKho','U') IS NULL THROW 55800,N'Can goi kho 015-016.',1;
IF OBJECT_ID('dbo.QuyTrinhCapHang','U') IS NOT NULL OR OBJECT_ID('dbo.PhanCongKhoTong','U') IS NOT NULL
 OR OBJECT_ID('dbo.QuyCachCapHang','U') IS NOT NULL OR OBJECT_ID('dbo.KiemDemCapHang','U') IS NOT NULL
 OR OBJECT_ID('dbo.ChiTietKiemDemCapHang','U') IS NOT NULL OR OBJECT_ID('dbo.SuKienCapHang','U') IS NOT NULL
 OR OBJECT_ID('dbo.ThongBaoCapHang','U') IS NOT NULL OR OBJECT_ID('dbo.VanChuyenCapHang','U') IS NOT NULL
 THROW 55800,N'Goi da ton tai hoac dang do dang; khong ghi de.',1;

ALTER TABLE dbo.Kho ADD CONSTRAINT UQ_Kho_MaLoai UNIQUE(MaKho,LoaiKho);
CREATE TABLE dbo.PhanCongKhoTong (
 MaTaiKhoan INT PRIMARY KEY REFERENCES dbo.TaiKhoan(MaTaiKhoan),MaKho INT NOT NULL,
 LoaiKho VARCHAR(10) NOT NULL DEFAULT 'Central' CHECK(LoaiKho='Central'),
 DangHoatDong BIT NOT NULL DEFAULT 1,MaNguoiPhanCong INT NULL REFERENCES dbo.TaiKhoan(MaTaiKhoan),AdminCucBo BIT NOT NULL,
 NgayCapNhat DATETIME2(0) NOT NULL DEFAULT SYSUTCDATETIME(),PhienBan ROWVERSION,
 FOREIGN KEY(MaKho,LoaiKho) REFERENCES dbo.Kho(MaKho,LoaiKho),
 CHECK((AdminCucBo=1 AND MaNguoiPhanCong IS NULL) OR (AdminCucBo=0 AND MaNguoiPhanCong IS NOT NULL))
);
-- Role continues to come from TaiKhoan/VaiTro; no extra global roles.
-- Assignment procedure must enforce active Staff/StoreManager + remove prior
-- branch access atomically. No existing users are reassigned by this script.

CREATE TABLE dbo.QuyCachCapHang (
 MaQuyCach INT IDENTITY PRIMARY KEY,MaSanPham INT NOT NULL REFERENCES dbo.SanPham(MaSanPham),
 KyHieuQuyCach VARCHAR(30) NOT NULL,TenQuyCach NVARCHAR(60) NOT NULL,
 DonViCoSo NVARCHAR(30) NOT NULL,HeSoQuyDoi INT NOT NULL CHECK(HeSoQuyDoi BETWEEN 1 AND 1000000),
 DangHoatDong BIT NOT NULL DEFAULT 1,MaNguoiCapNhat INT NULL REFERENCES dbo.TaiKhoan(MaTaiKhoan),
 NgayCapNhat DATETIME2(0) NOT NULL DEFAULT SYSUTCDATETIME(),PhienBan ROWVERSION,
 UNIQUE(MaSanPham,KyHieuQuyCach),CONSTRAINT UQ_QuyCach_SanPham UNIQUE(MaQuyCach,MaSanPham)
);
-- No universal carton/pack conversion is inferred or seeded.
ALTER TABLE dbo.ChiTietYeuCauCapHang ADD MaQuyCach INT NULL,SoLuongQuyCach INT NULL,
 HeSoQuyDoiSnapshot INT NULL,TenQuyCachSnapshot NVARCHAR(60) NULL,DonViCoSoSnapshot NVARCHAR(30) NULL;
GO
IF @@TRANCOUNT=0 OR (DB_NAME()<>N'QuanLyBanHangBI' AND DB_NAME() NOT LIKE N'SalesBI_WarehouseTest[_]%')
 THROW 55800,N'Can transaction va dung database dich.',1;
ALTER TABLE dbo.ChiTietYeuCauCapHang ADD
 CONSTRAINT FK_YeuCau_QuyCachSanPham FOREIGN KEY(MaQuyCach,MaSanPham) REFERENCES dbo.QuyCachCapHang(MaQuyCach,MaSanPham),
 CONSTRAINT CK_YeuCau_QuyDoiSnapshot CHECK(
  (MaQuyCach IS NULL AND SoLuongQuyCach IS NULL AND HeSoQuyDoiSnapshot IS NULL AND TenQuyCachSnapshot IS NULL AND DonViCoSoSnapshot IS NULL)
  OR (SoLuongQuyCach IS NOT NULL AND SoLuongQuyCach BETWEEN 1 AND 1000000 AND HeSoQuyDoiSnapshot IS NOT NULL AND HeSoQuyDoiSnapshot BETWEEN 1 AND 1000000
   AND TenQuyCachSnapshot IS NOT NULL AND DonViCoSoSnapshot IS NOT NULL
   AND CONVERT(BIGINT,SoLuongQuyCach)*HeSoQuyDoiSnapshot=SoLuong AND DonViCoSoSnapshot=DonViTinh));

CREATE TABLE dbo.QuyTrinhCapHang (
 MaYeuCau INT PRIMARY KEY REFERENCES dbo.YeuCauCapHang(MaYeuCau),PhienBanQuyTrinh TINYINT NOT NULL DEFAULT 2 CHECK(PhienBanQuyTrinh=2),
 MaPhieuChuyen INT NULL,
 TrangThai VARCHAR(30) NOT NULL DEFAULT 'Draft' CHECK(TrangThai IN('Draft','PendingManagerApproval','Rejected','ManagerApproved','WarehouseReview',
  'InsufficientStock','StockReserved','Prepared','PendingDispatchApproval','DispatchRejected','DispatchApproved','InTransit','PendingBranchReceipt','Discrepancy','Completed','Cancelled')),
 LyDoBoSung NVARCHAR(500) NOT NULL,MaTaiKhoanKhoXuLy INT NULL REFERENCES dbo.TaiKhoan(MaTaiKhoan),
 MaTaiKhoanDeXuatDoiSoat INT NULL REFERENCES dbo.TaiKhoan(MaTaiKhoan),MaTaiKhoanDongYDoiSoat INT NULL REFERENCES dbo.TaiKhoan(MaTaiKhoan),
 NoiDungDoiSoat NVARCHAR(1000) NULL,
 NgayTao DATETIME2(0) NOT NULL DEFAULT SYSUTCDATETIME(),NgayCapNhat DATETIME2(0) NOT NULL DEFAULT SYSUTCDATETIME(),PhienBan ROWVERSION,
 FOREIGN KEY(MaPhieuChuyen,MaYeuCau) REFERENCES dbo.PhieuChuyenKho(MaPhieuChuyen,MaYeuCau)
);
CREATE UNIQUE INDEX UX_QuyTrinh_PhieuChuyen ON dbo.QuyTrinhCapHang(MaPhieuChuyen) WHERE MaPhieuChuyen IS NOT NULL;
CREATE INDEX IX_QuyTrinh_TrangThai ON dbo.QuyTrinhCapHang(TrangThai,NgayCapNhat) INCLUDE(MaTaiKhoanKhoXuLy);

CREATE TABLE dbo.KiemDemCapHang (
 MaKiemDem INT IDENTITY PRIMARY KEY,MaYeuCau INT NOT NULL REFERENCES dbo.YeuCauCapHang(MaYeuCau),
 LoaiKiemDem VARCHAR(20) NOT NULL CHECK(LoaiKiemDem IN('Availability','Packing','Receipt')),
 MaTaiKhoan INT NULL REFERENCES dbo.TaiKhoan(MaTaiKhoan),MaNhanVien INT NOT NULL REFERENCES dbo.NhanVien(MaNhanVien),AdminCucBo BIT NOT NULL,
 DaDongGoi BIT NOT NULL DEFAULT 0,GhiChu NVARCHAR(1000) NOT NULL DEFAULT N'',
 DuLieuTheoLo NVARCHAR(MAX) NULL CHECK(DuLieuTheoLo IS NULL OR ISJSON(DuLieuTheoLo)=1),ThoiDiemUTC DATETIME2(0) NOT NULL DEFAULT SYSUTCDATETIME(),
 CONSTRAINT UQ_KiemDem_YeuCau UNIQUE(MaKiemDem,MaYeuCau),
 CHECK((AdminCucBo=1 AND MaTaiKhoan IS NULL) OR (AdminCucBo=0 AND MaTaiKhoan IS NOT NULL)),
 CHECK(LoaiKiemDem='Packing' OR DaDongGoi=0)
);
CREATE TABLE dbo.ChiTietKiemDemCapHang (
 MaKiemDem INT NOT NULL,MaYeuCau INT NOT NULL,MaDongYeuCau INT NOT NULL,MaSanPham INT NOT NULL,
 SoLuongDemCoSo INT NOT NULL CHECK(SoLuongDemCoSo BETWEEN 0 AND 1000000),
 SoLuongHongCoSo INT NOT NULL DEFAULT 0 CHECK(SoLuongHongCoSo>=0),
 TonGhiSoSnapshot BIGINT NULL,GiuChoSnapshot BIGINT NULL,KhaDungSnapshot BIGINT NULL,
 PRIMARY KEY(MaKiemDem,MaDongYeuCau),CHECK(SoLuongHongCoSo<=SoLuongDemCoSo),FOREIGN KEY(MaKiemDem,MaYeuCau) REFERENCES dbo.KiemDemCapHang(MaKiemDem,MaYeuCau),
 FOREIGN KEY(MaDongYeuCau,MaYeuCau,MaSanPham) REFERENCES dbo.ChiTietYeuCauCapHang(MaDongYeuCau,MaYeuCau,MaSanPham),
 CHECK((TonGhiSoSnapshot IS NULL AND GiuChoSnapshot IS NULL AND KhaDungSnapshot IS NULL)
  OR (TonGhiSoSnapshot IS NOT NULL AND GiuChoSnapshot IS NOT NULL AND KhaDungSnapshot IS NOT NULL
   AND TonGhiSoSnapshot>=0 AND GiuChoSnapshot>=0 AND KhaDungSnapshot>=0 AND TonGhiSoSnapshot-GiuChoSnapshot=KhaDungSnapshot))
);

CREATE TABLE dbo.SuKienCapHang (
 MaSuKien BIGINT IDENTITY PRIMARY KEY,MaYeuCau INT NOT NULL REFERENCES dbo.YeuCauCapHang(MaYeuCau),
 ThuTu INT NOT NULL CHECK(ThuTu>0),HanhDong VARCHAR(30) NOT NULL,TrangThaiTruoc VARCHAR(30) NULL,TrangThaiSau VARCHAR(30) NOT NULL,
 MaTaiKhoan INT NULL REFERENCES dbo.TaiKhoan(MaTaiKhoan),MaNhanVien INT NULL REFERENCES dbo.NhanVien(MaNhanVien),
 VaiTroSnapshot VARCHAR(30) NOT NULL CHECK(VaiTroSnapshot IN('Admin','StoreManager','Staff','Migration')),
 TenTaiKhoanSnapshot NVARCHAR(80) NOT NULL,HoTenSnapshot NVARCHAR(120) NOT NULL,
 LoaiTacNhan VARCHAR(20) NOT NULL CHECK(LoaiTacNhan IN('Account','LocalAdmin','Migration')),
 NoiDung NVARCHAR(1000) NOT NULL DEFAULT N'',DuLieuSnapshot NVARCHAR(MAX) NULL CHECK(DuLieuSnapshot IS NULL OR ISJSON(DuLieuSnapshot)=1),
 KhoaThaoTac VARCHAR(24) NOT NULL UNIQUE REFERENCES dbo.KhoaThaoTacKho(Khoa),ThoiDiemUTC DATETIME2(0) NOT NULL DEFAULT SYSUTCDATETIME(),
 UNIQUE(MaYeuCau,ThuTu),CHECK((LoaiTacNhan='Account' AND MaTaiKhoan IS NOT NULL AND MaNhanVien IS NOT NULL)
  OR (LoaiTacNhan IN('LocalAdmin','Migration') AND MaTaiKhoan IS NULL))
);
CREATE INDEX IX_SuKien_YeuCauThoiDiem ON dbo.SuKienCapHang(MaYeuCau,ThoiDiemUTC);
CREATE TABLE dbo.ThongBaoCapHang (
 MaThongBao BIGINT IDENTITY PRIMARY KEY,MaSuKien BIGINT NOT NULL REFERENCES dbo.SuKienCapHang(MaSuKien),
 MaTaiKhoan INT NOT NULL REFERENCES dbo.TaiKhoan(MaTaiKhoan),NoiDung NVARCHAR(500) NOT NULL,
 NgayTao DATETIME2(0) NOT NULL DEFAULT SYSUTCDATETIME(),DaDocLuc DATETIME2(0) NULL,UNIQUE(MaSuKien,MaTaiKhoan)
);
CREATE INDEX IX_ThongBao_NguoiNhan ON dbo.ThongBaoCapHang(MaTaiKhoan,DaDocLuc,MaThongBao);
CREATE TABLE dbo.VanChuyenCapHang (
 MaYeuCau INT PRIMARY KEY REFERENCES dbo.YeuCauCapHang(MaYeuCau),DonViVanChuyen NVARCHAR(150) NOT NULL DEFAULT N'',
 MaVanDon NVARCHAR(100) NOT NULL DEFAULT N'',ThongTinBanGiao NVARCHAR(500) NOT NULL DEFAULT N'',
 DuKienDenUTC DATETIME2(0) NULL,BanGiaoLucUTC DATETIME2(0) NULL,DenChiNhanhLucUTC DATETIME2(0) NULL,
 MaNguoiCapNhat INT NULL REFERENCES dbo.TaiKhoan(MaTaiKhoan),NgayCapNhat DATETIME2(0) NOT NULL DEFAULT SYSUTCDATETIME(),PhienBan ROWVERSION,
 CHECK(DenChiNhanhLucUTC IS NULL OR (BanGiaoLucUTC IS NOT NULL AND DenChiNhanhLucUTC>=BanGiaoLucUTC))
);
-- No seeds, old-request adoption, account assignments, runtime grants,
-- procedure changes or inventory changes. Those require a reviewed cutover.

GO
-- ===== 023_ThuTucCapHangHaiCap.sql (consolidated) =====
-- Candidate v2 procedures. Apply only with 022 and reviewed cutover.
IF @@TRANCOUNT=0 OR OBJECT_ID('dbo.QuyTrinhCapHang') IS NULL THROW 55800,'Schema 022 and outer transaction required',1;
GO
CREATE OR ALTER PROCEDURE dbo.usp_KiemTraQuyenCapHang
 @MaKho INT,@HanhDong VARCHAR(20),@MaNhanVien INT,@MaTaiKhoan INT=NULL,@AdminCucBo BIT=0
AS
BEGIN
 SET NOCOUNT ON;
 DECLARE @Loai VARCHAR(10),@CuaHang INT,@VaiTro VARCHAR(30),@CuaHangNguoiDung INT,@NhanVienTaiKhoan INT;
 SELECT @Loai=k.LoaiKho,@CuaHang=k.MaCuaHang FROM dbo.Kho k LEFT JOIN dbo.CuaHang c ON c.MaCuaHang=k.MaCuaHang
  WHERE k.MaKho=@MaKho AND k.DangHoatDong=1 AND (k.LoaiKho='Central' OR c.DangHoatDong=1);
 IF @Loai IS NULL OR (@HanhDong='Transfer' AND @Loai<>'Central') OR (@HanhDong IN('Request','Receive') AND @Loai<>'Branch')
  THROW 55201,N'Kho khong hop le.',1;
 SELECT @VaiTro=v.KyHieuVaiTro,@CuaHangNguoiDung=n.MaCuaHang,@NhanVienTaiKhoan=n.MaNhanVien
 FROM dbo.TaiKhoan a JOIN dbo.VaiTro v ON v.MaVaiTro=a.MaVaiTro JOIN dbo.NhanVien n ON n.MaNhanVien=a.MaNhanVien
 WHERE a.MaTaiKhoan=@MaTaiKhoan AND a.DangHoatDong=1 AND n.DangHoatDong=1;
 DECLARE @DuocPhep BIT=0;
 IF (@AdminCucBo=1 AND @MaTaiKhoan IS NULL) OR @VaiTro='Admin' SET @DuocPhep=1;
 ELSE IF @NhanVienTaiKhoan=@MaNhanVien AND (
  (@HanhDong='Request' AND @CuaHangNguoiDung=@CuaHang) OR
  (@HanhDong='Receive' AND @VaiTro='StoreManager' AND @CuaHangNguoiDung=@CuaHang) OR
  ((@HanhDong IN('Transfer','Receive') AND EXISTS(SELECT 1 FROM dbo.QuyenKho WHERE MaKho=@MaKho AND MaTaiKhoan=@MaTaiKhoan AND HanhDong=@HanhDong)) OR (@HanhDong='Transfer' AND @Loai='Central' AND @VaiTro IN('Staff','StoreManager') AND EXISTS(SELECT 1 FROM dbo.PhanCongKhoTong WHERE MaTaiKhoan=@MaTaiKhoan AND MaKho=@MaKho AND DangHoatDong=1)))) SET @DuocPhep=1;
 IF @DuocPhep=0 THROW 55203,N'Khong co quyen thao tac kho.',1;
 IF NOT EXISTS(SELECT 1 FROM dbo.NhanVien WHERE MaNhanVien=@MaNhanVien AND DangHoatDong=1 AND (@Loai='Central' OR MaCuaHang=@CuaHang))
  THROW 55202,N'Chon nhan vien thuc te tai kho/chi nhanh.',1;
END;
GO
-- Helpers are owner-only. Runtime receives EXECUTE only on the public gateways.
CREATE OR ALTER PROCEDURE dbo.usp_DanhTinhCapHangV2
 @TaiKhoan INT,@NhanVien INT,@Local BIT,@VaiTro VARCHAR(30) OUTPUT,@Kho INT OUTPUT,@Loai VARCHAR(10) OUTPUT
AS
BEGIN
 SET NOCOUNT ON;
 SET @VaiTro=NULL;SET @Kho=NULL;SET @Loai=NULL;
 IF @Local=1 AND @TaiKhoan IS NULL BEGIN
  IF NOT EXISTS(SELECT 1 FROM dbo.NhanVien WHERE MaNhanVien=@NhanVien AND DangHoatDong=1) THROW 55803,'Select an active actual employee',1;
  SET @VaiTro='Admin';RETURN;
 END;
 IF @Local=1 THROW 55803,'Invalid actor',1;
 SELECT @VaiTro=v.KyHieuVaiTro,@Kho=COALESCE(pc.MaKho,k.MaKho),@Loai=CASE WHEN pc.MaKho IS NOT NULL THEN 'Central' ELSE 'Branch' END
 FROM dbo.TaiKhoan a JOIN dbo.NhanVien n ON n.MaNhanVien=a.MaNhanVien JOIN dbo.VaiTro v ON v.MaVaiTro=a.MaVaiTro
 LEFT JOIN dbo.PhanCongKhoTong pc ON pc.MaTaiKhoan=a.MaTaiKhoan AND pc.DangHoatDong=1
 LEFT JOIN dbo.Kho k ON k.MaCuaHang=n.MaCuaHang AND k.LoaiKho='Branch' AND k.DangHoatDong=1
 LEFT JOIN dbo.CuaHang c ON c.MaCuaHang=n.MaCuaHang
 WHERE a.MaTaiKhoan=@TaiKhoan AND a.DangHoatDong=1 AND n.DangHoatDong=1
 AND (n.MaNhanVien=@NhanVien OR v.KyHieuVaiTro='Admin')
 AND (v.KyHieuVaiTro='Admin' OR pc.MaKho IS NOT NULL OR c.DangHoatDong=1);
 IF @VaiTro IS NULL OR @VaiTro NOT IN('Admin','StoreManager','Staff') THROW 55803,'Actor unavailable',1;
 IF @VaiTro<>'Admin' AND (@Kho IS NULL OR NOT EXISTS(SELECT 1 FROM dbo.Kho WHERE MaKho=@Kho AND DangHoatDong=1)) THROW 55803,'Work location unavailable',1;
END;
GO
CREATE OR ALTER PROCEDURE dbo.usp_SuKienCapHangV2
 @Id INT,@Action VARCHAR(20),@Before VARCHAR(30),@After VARCHAR(30),@Key VARCHAR(24),@Hash VARBINARY(32),
 @Account INT,@Employee INT,@Local BIT,@Role VARCHAR(30),@Reason NVARCHAR(1000),@Data NVARCHAR(MAX)=NULL
AS
BEGIN
 SET NOCOUNT ON;
 EXEC dbo.usp_KetThucCapHang @Key,@Hash,@Id,'StockRequest',@Action,@Employee,@Account,@Local,@Reason;
 DECLARE @Seq INT=(SELECT COALESCE(MAX(ThuTu),0)+1 FROM dbo.SuKienCapHang WITH(UPDLOCK,HOLDLOCK) WHERE MaYeuCau=@Id);
 INSERT dbo.SuKienCapHang(MaYeuCau,ThuTu,HanhDong,TrangThaiTruoc,TrangThaiSau,MaTaiKhoan,MaNhanVien,VaiTroSnapshot,TenTaiKhoanSnapshot,HoTenSnapshot,LoaiTacNhan,NoiDung,DuLieuSnapshot,KhoaThaoTac)
 SELECT @Id,@Seq,@Action,@Before,@After,@Account,COALESCE(a.MaNhanVien,@Employee),@Role,COALESCE(a.TenDangNhap,N'LocalAdmin'),
 CASE WHEN @Local=1 THEN N'Admin cục bộ' ELSE actorName.HoTen END,CASE WHEN @Local=1 THEN 'LocalAdmin' ELSE 'Account' END,@Reason,@Data,@Key
 FROM dbo.NhanVien n LEFT JOIN dbo.TaiKhoan a ON a.MaTaiKhoan=@Account LEFT JOIN dbo.NhanVien actorName ON actorName.MaNhanVien=a.MaNhanVien WHERE n.MaNhanVien=@Employee;
 DECLARE @Event BIGINT=SCOPE_IDENTITY();
 INSERT dbo.ThongBaoCapHang(MaSuKien,MaTaiKhoan,NoiDung)
 SELECT DISTINCT @Event,a.MaTaiKhoan,CONCAT(y.SoYeuCau,N': ',@After,N' ',LEFT(@Reason,300))
 FROM dbo.YeuCauCapHang y JOIN dbo.Kho k ON k.MaKho=y.MaKhoDich
 JOIN dbo.TaiKhoan a ON a.DangHoatDong=1 JOIN dbo.NhanVien n ON n.MaNhanVien=a.MaNhanVien AND n.DangHoatDong=1
 JOIN dbo.VaiTro v ON v.MaVaiTro=a.MaVaiTro LEFT JOIN dbo.PhanCongKhoTong pc ON pc.MaTaiKhoan=a.MaTaiKhoan AND pc.DangHoatDong=1
 JOIN dbo.QuyTrinhCapHang w ON w.MaYeuCau=y.MaYeuCau
 WHERE y.MaYeuCau=@Id AND @After<>'Draft' AND (
  (pc.MaKho IS NULL AND n.MaCuaHang=k.MaCuaHang AND (v.KyHieuVaiTro='StoreManager' OR n.MaNhanVien=y.MaNhanVien))
  OR (pc.MaKho IS NOT NULL AND EXISTS(SELECT 1 FROM dbo.SuKienCapHang e WHERE e.MaYeuCau=@Id AND e.HanhDong='managerApprove') AND @After NOT IN('PendingManagerApproval','Rejected') AND (v.KyHieuVaiTro='StoreManager' OR a.MaTaiKhoan=w.MaTaiKhoanKhoXuLy OR (@After='ManagerApproved' AND v.KyHieuVaiTro='Staff'))));
END;
GO
CREATE OR ALTER PROCEDURE dbo.usp_LuuYeuCauCapHangV2
 @MaKhoDich INT,@MaNhanVien INT,@DuLieu NVARCHAR(MAX),@GhiChu NVARCHAR(500),@Khoa VARCHAR(24),
 @MaYeuCau INT=NULL,@PhienBan BINARY(8)=NULL,@MaTaiKhoan INT=NULL,@AdminCucBo BIT=0
WITH EXECUTE AS OWNER
AS
BEGIN
 SET NOCOUNT ON;SET XACT_ABORT ON;
 BEGIN TRY
 BEGIN TRANSACTION;
 DECLARE @Role VARCHAR(30),@Kho INT,@Loai VARCHAR(10);
 EXEC dbo.usp_DanhTinhCapHangV2 @MaTaiKhoan,@MaNhanVien,@AdminCucBo,@Role OUTPUT,@Kho OUTPUT,@Loai OUTPUT;
 IF @Role<>'Admin' AND (@Loai<>'Branch' OR @Kho<>@MaKhoDich) THROW 55803,'Branch scope denied',1;
 IF NULLIF(LTRIM(RTRIM(@GhiChu)),N'') IS NULL OR ISJSON(@DuLieu)<>1 THROW 55804,'Reason and items required',1;
 DECLARE @Hash VARBINARY(32)=HASHBYTES('SHA2_256',CONCAT('V2Save|',@MaYeuCau,'|',@MaKhoDich,'|',@MaNhanVien,'|',@MaTaiKhoan,'|',@GhiChu,'|',@DuLieu,'|',CONVERT(VARCHAR(16),@PhienBan,2))),@Replay BIT,@Id INT=@MaYeuCau;
 EXEC dbo.usp_BatDauCapHang @Khoa,@Hash,@Id OUTPUT,@Replay OUTPUT;
 IF @Replay=1 BEGIN COMMIT;SELECT @Id AS id;RETURN;END;
 DECLARE @Rows TABLE(productId INT PRIMARY KEY,quantity INT,packId INT,factor INT,baseQty BIGINT,unit NVARCHAR(30),packName NVARCHAR(60));
 INSERT @Rows(productId,quantity,packId) SELECT productId,quantity,packId FROM OPENJSON(@DuLieu) WITH(productId INT,quantity INT,packId INT);
 IF (SELECT COUNT(*) FROM @Rows) NOT BETWEEN 1 AND 50 OR EXISTS(SELECT 1 FROM @Rows WHERE quantity IS NULL OR quantity NOT BETWEEN 1 AND 1000000) THROW 55804,'Invalid quantities',1;
 UPDATE r SET factor=CASE WHEN r.packId IS NULL THEN 1 ELSE q.HeSoQuyDoi END,unit=p.DonViTinh,packName=CASE WHEN r.packId IS NULL THEN p.DonViTinh ELSE q.TenQuyCach END
 FROM @Rows r JOIN dbo.SanPham p WITH(HOLDLOCK) ON p.MaSanPham=r.productId
 LEFT JOIN dbo.QuyCachCapHang q WITH(HOLDLOCK) ON q.MaQuyCach=r.packId AND q.MaSanPham=p.MaSanPham AND q.DangHoatDong=1 AND q.DonViCoSo=p.DonViTinh;
 UPDATE @Rows SET baseQty=CONVERT(BIGINT,quantity)*factor;
 IF EXISTS(SELECT 1 FROM @Rows WHERE factor IS NULL OR NULLIF(LTRIM(RTRIM(unit)),N'') IS NULL OR baseQty NOT BETWEEN 1 AND 1000000) THROW 55804,'Pack conversion unavailable',1;
 DECLARE @OldVersion BINARY(8),@OldStage VARCHAR(30);
 IF @Id IS NOT NULL BEGIN
  SELECT @OldStage=TrangThai FROM dbo.QuyTrinhCapHang WITH(UPDLOCK,HOLDLOCK) WHERE MaYeuCau=@Id AND PhienBan=@PhienBan;
  IF @OldStage<>'Draft' OR @OldStage IS NULL THROW 55806,'Draft changed',1;
  SELECT @OldVersion=PhienBan FROM dbo.YeuCauCapHang WHERE MaYeuCau=@Id;
 END;
 DECLARE @Payload NVARCHAR(MAX)=(SELECT productId,CONVERT(INT,baseQty) AS quantity FROM @Rows ORDER BY productId FOR JSON PATH),@InnerKey VARCHAR(24)=LEFT(CONVERT(VARCHAR(64),HASHBYTES('SHA2_256',CONCAT(@Khoa,'Save')),2),24);
 DECLARE @Result TABLE(id INT);
 INSERT @Result EXEC dbo.usp_LuuYeuCauCapHang @MaKhoDich,@MaNhanVien,@Payload,@GhiChu,@InnerKey,@Id,@OldVersion,@MaTaiKhoan,@AdminCucBo;
 SELECT @Id=id FROM @Result;
 IF @MaYeuCau IS NULL INSERT dbo.QuyTrinhCapHang(MaYeuCau,LyDoBoSung) VALUES(@Id,@GhiChu);
 ELSE UPDATE dbo.QuyTrinhCapHang SET LyDoBoSung=@GhiChu,NgayCapNhat=SYSUTCDATETIME() WHERE MaYeuCau=@Id;
 UPDATE d SET MaQuyCach=r.packId,SoLuongQuyCach=r.quantity,HeSoQuyDoiSnapshot=r.factor,TenQuyCachSnapshot=r.packName,DonViCoSoSnapshot=r.unit
 FROM dbo.ChiTietYeuCauCapHang d JOIN @Rows r ON r.productId=d.MaSanPham WHERE d.MaYeuCau=@Id;
 EXEC dbo.usp_SuKienCapHangV2 @Id,'Save',@OldStage,'Draft',@Khoa,@Hash,@MaTaiKhoan,@MaNhanVien,@AdminCucBo,@Role,@GhiChu,@DuLieu;
 COMMIT;SELECT @Id AS id;
 END TRY BEGIN CATCH IF @@TRANCOUNT>0 ROLLBACK;THROW;END CATCH
END;
GO
CREATE OR ALTER PROCEDURE dbo.usp_ThaoTacCapHangV2
 @MaYeuCau INT,@HanhDong VARCHAR(20),@PhienBan BINARY(8),@Khoa VARCHAR(24),@MaNhanVien INT,
 @DuLieu NVARCHAR(MAX)=N'{}',@LyDo NVARCHAR(1000)=N'',@MaTaiKhoan INT=NULL,@AdminCucBo BIT=0
WITH EXECUTE AS OWNER
AS
BEGIN
 SET NOCOUNT ON;SET XACT_ABORT ON;
 BEGIN TRY
 BEGIN TRANSACTION;
 DECLARE @Role VARCHAR(30),@Kho INT,@Loai VARCHAR(10),@Hash VARBINARY(32)=HASHBYTES('SHA2_256',CONCAT('V2Action|',@MaYeuCau,'|',@HanhDong,'|',CONVERT(VARCHAR(16),@PhienBan,2),'|',@MaTaiKhoan,'|',@MaNhanVien,'|',@DuLieu,'|',@LyDo)),@Replay BIT,@Id INT=@MaYeuCau;
 EXEC dbo.usp_DanhTinhCapHangV2 @MaTaiKhoan,@MaNhanVien,@AdminCucBo,@Role OUTPUT,@Kho OUTPUT,@Loai OUTPUT;
 EXEC dbo.usp_BatDauCapHang @Khoa,@Hash,@Id OUTPUT,@Replay OUTPUT;
 DECLARE @Stage VARCHAR(30),@Next VARCHAR(30),@Dest INT,@Source INT=(SELECT MaKho FROM dbo.Kho WHERE LoaiKho='Central' AND DangHoatDong=1),@Creator INT,@Assigned INT,@Transfer INT,@Version BINARY(8);
 SELECT @Stage=w.TrangThai,@Dest=y.MaKhoDich,@Creator=y.MaNhanVien,@Assigned=w.MaTaiKhoanKhoXuLy,@Transfer=w.MaPhieuChuyen,@Version=w.PhienBan
 FROM dbo.QuyTrinhCapHang w WITH(UPDLOCK,HOLDLOCK) JOIN dbo.YeuCauCapHang y ON y.MaYeuCau=w.MaYeuCau WHERE w.MaYeuCau=@Id;
 IF @Stage IS NULL THROW 55807,'Workflow not found',1;
 DECLARE @Branch BIT=CASE WHEN @Loai='Branch' AND @Kho=@Dest THEN 1 ELSE 0 END,@Central BIT=CASE WHEN @Loai='Central' AND @Kho=@Source THEN 1 ELSE 0 END;
 IF @Role<>'Admin' AND @Branch=0 AND @Central=0 THROW 55803,'Location denied',1;
 IF @Role<>'Admin' AND @Central=1 AND ((@Role='Staff' AND NOT(@Assigned=@MaTaiKhoan OR (@Assigned IS NULL AND @Stage='ManagerApproved'))) OR @Stage IN('Draft','PendingManagerApproval','Rejected')) THROW 55803,'Warehouse queue denied',1;
 IF @Replay=1 BEGIN COMMIT;SELECT @Id AS id;RETURN;END;
 IF @Version<>@PhienBan OR @PhienBan IS NULL THROW 55806,'Workflow changed',1;
 IF ISJSON(@DuLieu)<>1 THROW 55804,'Invalid payload',1;
 DECLARE @BM BIT=CASE WHEN @Branch=1 AND @Role='StoreManager' THEN 1 ELSE 0 END,@WM BIT=CASE WHEN @Central=1 AND @Role='StoreManager' THEN 1 ELSE 0 END,
 @WS BIT=CASE WHEN @Central=1 AND @Role='Staff' AND @Assigned=@MaTaiKhoan THEN 1 ELSE 0 END,
 @Receiver BIT=CASE WHEN @Branch=1 AND (@Role='StoreManager' OR EXISTS(SELECT 1 FROM dbo.QuyenKho WHERE MaTaiKhoan=@MaTaiKhoan AND MaKho=@Dest AND HanhDong='Receive')) THEN 1 ELSE 0 END;
 DECLARE @Admin BIT=CASE WHEN @Role='Admin' THEN 1 ELSE 0 END;
 IF @HanhDong IN('managerApprove','managerReject') AND (@Creator=@MaNhanVien OR EXISTS(SELECT 1 FROM dbo.TaiKhoan WHERE MaTaiKhoan=@MaTaiKhoan AND MaNhanVien=@Creator)) THROW 55803,'Cannot approve own request',1;
 IF @HanhDong IN('managerReject','shortage','rejectDispatch','releaseForRecount','discrepancy','proposeResolution','acceptResolution','cancel') AND NULLIF(LTRIM(RTRIM(@LyDo)),N'') IS NULL THROW 55804,'Reason required',1;
 SET @Next=CASE
 WHEN @HanhDong='submit' AND @Stage='Draft' AND (@Admin=1 OR (@Branch=1 AND @Creator=@MaNhanVien)) THEN 'PendingManagerApproval'
 WHEN @HanhDong='managerApprove' AND @Stage='PendingManagerApproval' AND (@Admin=1 OR @BM=1) AND JSON_VALUE(@DuLieu,'$.confirmed')='true' THEN 'ManagerApproved'
 WHEN @HanhDong='managerReject' AND @Stage='PendingManagerApproval' AND (@Admin=1 OR @BM=1) THEN 'Rejected'
 WHEN @HanhDong='claim' AND @Stage='ManagerApproved' AND (@Admin=1 OR (@Central=1 AND @Role='Staff' AND @Assigned IS NULL)) THEN 'WarehouseReview'
 WHEN @HanhDong='shortage' AND @Stage='WarehouseReview' AND (@Admin=1 OR @WS=1) THEN 'InsufficientStock'
 WHEN @HanhDong='retry' AND @Stage='InsufficientStock' AND (@Admin=1 OR @WM=1) THEN 'WarehouseReview'
 WHEN @HanhDong='reserve' AND @Stage='WarehouseReview' AND (@Admin=1 OR @WS=1) THEN 'StockReserved'
 WHEN @HanhDong='pack' AND @Stage='StockReserved' AND (@Admin=1 OR @WS=1) AND JSON_VALUE(@DuLieu,'$.packed')='true' THEN 'Prepared'
 WHEN @HanhDong='requestDispatch' AND @Stage='Prepared' AND (@Admin=1 OR @WS=1) THEN 'PendingDispatchApproval'
 WHEN @HanhDong='approveDispatch' AND @Stage='PendingDispatchApproval' AND (@Admin=1 OR @WM=1) THEN 'DispatchApproved'
 WHEN @HanhDong='rejectDispatch' AND @Stage='PendingDispatchApproval' AND (@Admin=1 OR @WM=1) THEN 'DispatchRejected'
 WHEN @HanhDong='releaseForRecount' AND @Stage='DispatchRejected' AND (@Admin=1 OR @WM=1) THEN 'WarehouseReview'
 WHEN @HanhDong='repack' AND @Stage='DispatchRejected' AND (@Admin=1 OR @WM=1) THEN 'StockReserved'
 WHEN @HanhDong='dispatch' AND @Stage='DispatchApproved' AND (@Admin=1 OR @WM=1) THEN 'InTransit'
 WHEN @HanhDong='updateShipping' AND @Stage IN('DispatchApproved','InTransit','PendingBranchReceipt') AND (@Admin=1 OR @WM=1) THEN @Stage
 WHEN @HanhDong='arrive' AND @Stage='InTransit' AND (@Admin=1 OR @Receiver=1) THEN 'PendingBranchReceipt'
 WHEN @HanhDong='receive' AND @Stage='PendingBranchReceipt' AND (@Admin=1 OR @Receiver=1) THEN 'Completed'
 WHEN @HanhDong='discrepancy' AND @Stage='PendingBranchReceipt' AND (@Admin=1 OR @Receiver=1) THEN 'Discrepancy'
 WHEN @HanhDong='proposeResolution' AND @Stage='Discrepancy' AND (@Admin=1 OR @WM=1) THEN 'Discrepancy'
 WHEN @HanhDong='acceptResolution' AND @Stage='Discrepancy' AND (@Admin=1 OR @BM=1) THEN 'PendingBranchReceipt'
 WHEN @HanhDong='cancel' AND @Stage IN('Draft','PendingManagerApproval') AND (@Admin=1 OR (@Branch=1 AND @Creator=@MaNhanVien) OR (@Stage='PendingManagerApproval' AND @BM=1)) THEN 'Cancelled'
 WHEN @HanhDong='cancel' AND @Stage IN('ManagerApproved','WarehouseReview','InsufficientStock','StockReserved','Prepared','PendingDispatchApproval','DispatchRejected','DispatchApproved') AND (@Admin=1 OR @WM=1) THEN 'Cancelled' END;
 IF @Next IS NULL THROW 55806,'Action or state denied',1;
 DECLARE @OldVer BINARY(8),@InnerKey VARCHAR(24)=LEFT(CONVERT(VARCHAR(64),HASHBYTES('SHA2_256',CONCAT(@Khoa,'Engine')),2),24),@EngineAction VARCHAR(20),@Items NVARCHAR(MAX)=JSON_QUERY(@DuLieu,'$.items');
 IF @HanhDong='submit' BEGIN
  SELECT @OldVer=PhienBan FROM dbo.YeuCauCapHang WHERE MaYeuCau=@Id;
  EXEC dbo.usp_ThaoTacYeuCauCapHang @Id,'Submit',@OldVer,@InnerKey,@MaNhanVien,N'',@MaTaiKhoan,@AdminCucBo;
 END;
 IF @HanhDong='managerReject' UPDATE dbo.YeuCauCapHang SET TrangThai='Rejected' WHERE MaYeuCau=@Id AND TrangThai='Submitted';
 IF @HanhDong='claim' BEGIN
  SELECT @Transfer=MaPhieuChuyen FROM dbo.PhieuChuyenKho WHERE MaYeuCau=@Id;
  IF @Transfer IS NULL BEGIN
   SELECT @OldVer=PhienBan FROM dbo.YeuCauCapHang WHERE MaYeuCau=@Id;
   DECLARE @New TABLE(id INT);INSERT @New EXEC dbo.usp_TaoPhieuChuyenKho @Id,@OldVer,@InnerKey,@MaNhanVien,@MaTaiKhoan,@AdminCucBo;SELECT @Transfer=id FROM @New;
  END;
  UPDATE dbo.QuyTrinhCapHang SET MaTaiKhoanKhoXuLy=@MaTaiKhoan,MaPhieuChuyen=@Transfer WHERE MaYeuCau=@Id;
 END;
 IF @HanhDong IN('reserve','pack','shortage') BEGIN
  IF @Items IS NULL THROW 55804,'Counted quantities required',1;
  DECLARE @Count TABLE(productId INT PRIMARY KEY,quantity INT);
  INSERT @Count SELECT productId,quantity FROM OPENJSON(@Items) WITH(productId INT,quantity INT);
  IF (SELECT COUNT(*) FROM @Count) NOT BETWEEN 1 AND 50 OR EXISTS(SELECT 1 FROM @Count WHERE quantity IS NULL OR quantity NOT BETWEEN 0 AND 1000000)
   OR EXISTS(SELECT productId FROM @Count EXCEPT SELECT MaSanPham FROM dbo.ChiTietYeuCauCapHang WHERE MaYeuCau=@Id)
   OR EXISTS(SELECT MaSanPham FROM dbo.ChiTietYeuCauCapHang WHERE MaYeuCau=@Id EXCEPT SELECT productId FROM @Count) THROW 55804,'Counted lines do not match request',1;
  IF @HanhDong<>'shortage' AND EXISTS(SELECT 1 FROM @Count c JOIN dbo.ChiTietYeuCauCapHang d ON d.MaYeuCau=@Id AND d.MaSanPham=c.productId WHERE c.quantity<>d.SoLuong) THROW 55804,'Counted amounts do not match',1;
  INSERT dbo.KiemDemCapHang(MaYeuCau,LoaiKiemDem,MaTaiKhoan,MaNhanVien,AdminCucBo,DaDongGoi,GhiChu)
  VALUES(@Id,CASE WHEN @HanhDong='pack' THEN 'Packing' ELSE 'Availability' END,@MaTaiKhoan,@MaNhanVien,@AdminCucBo,CASE WHEN @HanhDong='pack' THEN 1 ELSE 0 END,@LyDo);
  DECLARE @CountId INT=SCOPE_IDENTITY();
  INSERT dbo.ChiTietKiemDemCapHang(MaKiemDem,MaYeuCau,MaDongYeuCau,MaSanPham,SoLuongDemCoSo)
  SELECT @CountId,@Id,d.MaDongYeuCau,d.MaSanPham,c.quantity FROM @Count c JOIN dbo.ChiTietYeuCauCapHang d ON d.MaYeuCau=@Id AND d.MaSanPham=c.productId;
 END;
 IF @HanhDong='approveDispatch' AND NOT EXISTS(SELECT 1 FROM dbo.KiemDemCapHang WHERE MaYeuCau=@Id AND LoaiKiemDem='Packing' AND DaDongGoi=1) THROW 55804,'Packing record required',1;
 IF @HanhDong='reserve' SET @EngineAction='Approve';
 IF @HanhDong='dispatch' SET @EngineAction='Dispatch';
 IF @HanhDong='receive' SET @EngineAction='Receive';
 IF @HanhDong='discrepancy' SET @EngineAction='Incident';
 IF @EngineAction IS NOT NULL BEGIN
  SELECT @OldVer=PhienBan FROM dbo.PhieuChuyenKho WHERE MaPhieuChuyen=@Transfer;
  IF @HanhDong IN('receive','discrepancy') AND @Items IS NULL THROW 55804,'Actual lot counts required',1;
  EXEC dbo.usp_ThaoTacPhieuChuyenKho @Transfer,@EngineAction,@OldVer,@InnerKey,@MaNhanVien,@Items,@LyDo,N'',@MaTaiKhoan,@AdminCucBo;
 END;
 IF @HanhDong='releaseForRecount' BEGIN
  SET @DuLieu=(SELECT MaLo AS lotId,MaSanPham AS productId,SoLuong AS quantity FROM dbo.PhanBoLoChuyen WHERE MaPhieuChuyen=@Transfer FOR JSON PATH);
  DELETE dbo.PhanBoLoChuyen WHERE MaPhieuChuyen=@Transfer;
  UPDATE dbo.PhieuChuyenKho SET TrangThai='Draft' WHERE MaPhieuChuyen=@Transfer AND TrangThai='Approved';
  UPDATE dbo.YeuCauCapHang SET TrangThai='Submitted' WHERE MaYeuCau=@Id;
 END;
 IF @HanhDong='cancel' BEGIN
  IF EXISTS(SELECT 1 FROM dbo.PhieuChuyenKho WHERE MaYeuCau=@Id AND TrangThai NOT IN('Draft','Approved')) THROW 55806,'Cannot cancel after dispatch',1;
  UPDATE dbo.PhieuChuyenKho SET TrangThai='Cancelled' WHERE MaYeuCau=@Id;
  UPDATE dbo.YeuCauCapHang SET TrangThai='Cancelled' WHERE MaYeuCau=@Id;
 END;
 IF @HanhDong='proposeResolution' UPDATE dbo.QuyTrinhCapHang SET MaTaiKhoanDeXuatDoiSoat=@MaTaiKhoan,MaTaiKhoanDongYDoiSoat=NULL,NoiDungDoiSoat=@LyDo WHERE MaYeuCau=@Id;
 IF @HanhDong='acceptResolution' BEGIN
  IF NOT EXISTS(SELECT 1 FROM dbo.QuyTrinhCapHang WHERE MaYeuCau=@Id AND NoiDungDoiSoat IS NOT NULL) THROW 55804,'Central resolution required',1;
  IF EXISTS(SELECT 1 FROM dbo.SuKienCapHang WHERE MaSuKien=(SELECT MAX(MaSuKien) FROM dbo.SuKienCapHang WHERE MaYeuCau=@Id AND HanhDong='proposeResolution') AND (MaNhanVien=@MaNhanVien OR MaTaiKhoan=@MaTaiKhoan)) THROW 55803,'Two distinct reviewers required',1;
  UPDATE dbo.QuyTrinhCapHang SET MaTaiKhoanDongYDoiSoat=@MaTaiKhoan WHERE MaYeuCau=@Id;
  UPDATE dbo.SuCoNhanHang SET DaXuLy=1,KetQuaXuLy=@LyDo,BangChungXuLy=N'Đã đối soát hai bên trong quy trình v2',NgayXuLy=SYSUTCDATETIME() WHERE MaPhieuChuyen=@Transfer AND DaXuLy=0;
  UPDATE dbo.PhieuChuyenKho SET TrangThai='Shipping' WHERE MaPhieuChuyen=@Transfer AND TrangThai='Incident';
 END;
 IF @HanhDong='discrepancy' UPDATE dbo.QuyTrinhCapHang SET NoiDungDoiSoat=NULL,MaTaiKhoanDeXuatDoiSoat=NULL,MaTaiKhoanDongYDoiSoat=NULL WHERE MaYeuCau=@Id;
 IF @HanhDong='dispatch' BEGIN
  IF NOT EXISTS(SELECT 1 FROM dbo.VanChuyenCapHang WHERE MaYeuCau=@Id) INSERT dbo.VanChuyenCapHang(MaYeuCau) VALUES(@Id);
  UPDATE dbo.VanChuyenCapHang SET DonViVanChuyen=COALESCE(JSON_VALUE(@DuLieu,'$.carrier'),N''),MaVanDon=COALESCE(JSON_VALUE(@DuLieu,'$.tracking'),N''),BanGiaoLucUTC=SYSUTCDATETIME(),MaNguoiCapNhat=@MaTaiKhoan WHERE MaYeuCau=@Id;
 END;
 IF @HanhDong='updateShipping' BEGIN
  IF NOT EXISTS(SELECT 1 FROM dbo.VanChuyenCapHang WHERE MaYeuCau=@Id) INSERT dbo.VanChuyenCapHang(MaYeuCau) VALUES(@Id);
  UPDATE dbo.VanChuyenCapHang SET DonViVanChuyen=COALESCE(JSON_VALUE(@DuLieu,'$.carrier'),N''),MaVanDon=COALESCE(JSON_VALUE(@DuLieu,'$.tracking'),N''),NgayCapNhat=SYSUTCDATETIME(),MaNguoiCapNhat=@MaTaiKhoan WHERE MaYeuCau=@Id;
 END;
 IF @HanhDong='arrive' UPDATE dbo.VanChuyenCapHang SET DenChiNhanhLucUTC=SYSUTCDATETIME(),NgayCapNhat=SYSUTCDATETIME(),MaNguoiCapNhat=@MaTaiKhoan WHERE MaYeuCau=@Id;
 IF @HanhDong IN('receive','discrepancy') INSERT dbo.KiemDemCapHang(MaYeuCau,LoaiKiemDem,MaTaiKhoan,MaNhanVien,AdminCucBo,GhiChu,DuLieuTheoLo) VALUES(@Id,'Receipt',@MaTaiKhoan,@MaNhanVien,@AdminCucBo,@LyDo,@Items);
 UPDATE dbo.QuyTrinhCapHang SET TrangThai=@Next,NgayCapNhat=SYSUTCDATETIME() WHERE MaYeuCau=@Id;
 EXEC dbo.usp_SuKienCapHangV2 @Id,@HanhDong,@Stage,@Next,@Khoa,@Hash,@MaTaiKhoan,@MaNhanVien,@AdminCucBo,@Role,@LyDo,@DuLieu;
 COMMIT;SELECT @Id AS id;
 END TRY BEGIN CATCH IF @@TRANCOUNT>0 ROLLBACK;THROW;END CATCH
END;
GO
GRANT SELECT ON dbo.PhanCongKhoTong TO salesbi_runtime;
GRANT SELECT ON dbo.QuyCachCapHang TO salesbi_runtime;
GRANT SELECT ON dbo.QuyTrinhCapHang TO salesbi_runtime;
GRANT SELECT ON dbo.KiemDemCapHang TO salesbi_runtime;
GRANT SELECT ON dbo.ChiTietKiemDemCapHang TO salesbi_runtime;
GRANT SELECT ON dbo.SuKienCapHang TO salesbi_runtime;
GRANT SELECT ON dbo.ThongBaoCapHang TO salesbi_runtime;
GRANT SELECT ON dbo.VanChuyenCapHang TO salesbi_runtime;
GRANT EXECUTE ON dbo.usp_LuuYeuCauCapHangV2 TO salesbi_runtime;
GRANT EXECUTE ON dbo.usp_ThaoTacCapHangV2 TO salesbi_runtime;
DENY EXECUTE ON dbo.usp_LuuYeuCauCapHang TO salesbi_runtime;
DENY EXECUTE ON dbo.usp_ThaoTacYeuCauCapHang TO salesbi_runtime;
DENY EXECUTE ON dbo.usp_TaoPhieuChuyenKho TO salesbi_runtime;
DENY EXECUTE ON dbo.usp_ThaoTacPhieuChuyenKho TO salesbi_runtime;
GO

GO
-- ===== 024_PhanCongVaThongBaoCapHang.sql (consolidated) =====
IF @@TRANCOUNT=0 OR OBJECT_ID('dbo.usp_ThaoTacCapHangV2') IS NULL THROW 55800,'Package 022-023 required',1;
GO
CREATE OR ALTER PROCEDURE dbo.usp_PhanCongDiaDiemV2
 @Target INT,@Warehouse INT,@Account INT=NULL,@Local BIT=0
WITH EXECUTE AS OWNER
AS
BEGIN
 SET NOCOUNT ON;SET XACT_ABORT ON;
 BEGIN TRY
 BEGIN TRANSACTION;
 IF NOT(@Local=1 AND @Account IS NULL) AND NOT EXISTS(SELECT 1 FROM dbo.TaiKhoan a JOIN dbo.VaiTro v ON v.MaVaiTro=a.MaVaiTro JOIN dbo.NhanVien n ON n.MaNhanVien=a.MaNhanVien WHERE a.MaTaiKhoan=@Account AND a.DangHoatDong=1 AND n.DangHoatDong=1 AND v.KyHieuVaiTro='Admin') THROW 55803,'Admin only',1;
 DECLARE @Employee INT,@Type VARCHAR(10),@Store INT;
 SELECT @Employee=n.MaNhanVien FROM dbo.TaiKhoan a WITH(UPDLOCK,HOLDLOCK) JOIN dbo.NhanVien n ON n.MaNhanVien=a.MaNhanVien JOIN dbo.VaiTro v ON v.MaVaiTro=a.MaVaiTro WHERE a.MaTaiKhoan=@Target AND a.DangHoatDong=1 AND n.DangHoatDong=1 AND v.KyHieuVaiTro IN('Staff','StoreManager');
 SELECT @Type=k.LoaiKho,@Store=k.MaCuaHang FROM dbo.Kho k LEFT JOIN dbo.CuaHang c ON c.MaCuaHang=k.MaCuaHang WHERE k.MaKho=@Warehouse AND k.DangHoatDong=1 AND (k.LoaiKho='Central' OR c.DangHoatDong=1);
 IF @Employee IS NULL OR @Type IS NULL THROW 55804,'Invalid account/location',1;
 IF EXISTS(SELECT 1 FROM dbo.QuyTrinhCapHang WHERE MaTaiKhoanKhoXuLy=@Target AND TrangThai NOT IN('Completed','Rejected','Cancelled')) THROW 55806,'Employee still has active warehouse tasks',1;
 DELETE dbo.QuyenKho WHERE MaTaiKhoan=@Target;
 UPDATE dbo.NhanVien SET MaCuaHang=@Store WHERE MaNhanVien=@Employee;
 IF @Type='Central' BEGIN
  IF EXISTS(SELECT 1 FROM dbo.PhanCongKhoTong WHERE MaTaiKhoan=@Target) UPDATE dbo.PhanCongKhoTong SET MaKho=@Warehouse,DangHoatDong=1,MaNguoiPhanCong=@Account,AdminCucBo=@Local,NgayCapNhat=SYSUTCDATETIME() WHERE MaTaiKhoan=@Target;
  ELSE INSERT dbo.PhanCongKhoTong(MaTaiKhoan,MaKho,MaNguoiPhanCong,AdminCucBo) VALUES(@Target,@Warehouse,@Account,@Local);
  INSERT dbo.QuyenKho VALUES(@Target,@Warehouse,'Read');
 END ELSE BEGIN
  UPDATE dbo.PhanCongKhoTong SET DangHoatDong=0,MaNguoiPhanCong=@Account,AdminCucBo=@Local,NgayCapNhat=SYSUTCDATETIME() WHERE MaTaiKhoan=@Target;
  INSERT dbo.QuyenKho VALUES(@Target,@Warehouse,'Receive');
 END;
 DELETE dbo.PhienDangNhap WHERE MaTaiKhoan=@Target;
 INSERT dbo.NhatKyKho(LoaiDoiTuong,MaDoiTuong,HanhDong,MaTaiKhoan,LoaiTacNhan,DuLieu) VALUES('WorkLocation',@Target,'Assign',@Account,CASE WHEN @Local=1 THEN 'LocalAdmin' ELSE 'Account' END,CONCAT(N'{"warehouseId":',@Warehouse,N'}'));
 COMMIT;
 END TRY BEGIN CATCH IF @@TRANCOUNT>0 ROLLBACK;THROW;END CATCH
END;
GO
CREATE OR ALTER PROCEDURE dbo.usp_DocThongBaoCapHangV2 @Id BIGINT,@Account INT
WITH EXECUTE AS OWNER AS
BEGIN
 SET NOCOUNT ON;
 UPDATE dbo.ThongBaoCapHang SET DaDocLuc=COALESCE(DaDocLuc,SYSUTCDATETIME()) WHERE MaThongBao=@Id AND MaTaiKhoan=@Account;
 IF @@ROWCOUNT=0 THROW 55807,'Notification not found',1;
END;
GO
CREATE OR ALTER PROCEDURE dbo.usp_QuyCachCapHangV2
 @Product INT,@Id INT=NULL,@Code VARCHAR(30),@Name NVARCHAR(60),@Factor INT,@Active BIT,@Version BINARY(8)=NULL,@Account INT=NULL,@Local BIT=0
WITH EXECUTE AS OWNER AS
BEGIN
 SET NOCOUNT ON;SET XACT_ABORT ON;
 BEGIN TRY
 BEGIN TRANSACTION;
 IF NOT(@Local=1 AND @Account IS NULL) AND NOT EXISTS(SELECT 1 FROM dbo.TaiKhoan a JOIN dbo.VaiTro v ON v.MaVaiTro=a.MaVaiTro WHERE a.MaTaiKhoan=@Account AND a.DangHoatDong=1 AND v.KyHieuVaiTro='Admin') THROW 55803,'Admin only',1;
 DECLARE @Unit NVARCHAR(30)=(SELECT DonViTinh FROM dbo.SanPham WITH(UPDLOCK,HOLDLOCK) WHERE MaSanPham=@Product AND DangHoatDong=1);
 IF NULLIF(LTRIM(RTRIM(@Unit)),N'') IS NULL OR @Factor NOT BETWEEN 1 AND 1000000 OR LEN(LTRIM(RTRIM(@Code)))=0 OR LEN(LTRIM(RTRIM(@Name)))=0 THROW 55804,'Invalid pack',1;
 IF @Id IS NULL BEGIN
  INSERT dbo.QuyCachCapHang(MaSanPham,KyHieuQuyCach,TenQuyCach,DonViCoSo,HeSoQuyDoi,DangHoatDong,MaNguoiCapNhat) VALUES(@Product,@Code,@Name,@Unit,@Factor,@Active,@Account);
  SET @Id=SCOPE_IDENTITY();
 END ELSE BEGIN
  IF NOT EXISTS(SELECT 1 FROM dbo.QuyCachCapHang WITH(UPDLOCK,HOLDLOCK) WHERE MaQuyCach=@Id AND MaSanPham=@Product AND PhienBan=@Version) THROW 55806,'Pack changed',1;
  IF EXISTS(SELECT 1 FROM dbo.ChiTietYeuCauCapHang WHERE MaQuyCach=@Id) AND EXISTS(SELECT 1 FROM dbo.QuyCachCapHang WHERE MaQuyCach=@Id AND (HeSoQuyDoi<>@Factor OR KyHieuQuyCach<>@Code OR TenQuyCach<>@Name OR DonViCoSo<>@Unit)) THROW 55806,'Used pack is immutable',1;
  UPDATE dbo.QuyCachCapHang SET KyHieuQuyCach=@Code,TenQuyCach=@Name,HeSoQuyDoi=@Factor,DonViCoSo=@Unit,DangHoatDong=@Active,MaNguoiCapNhat=@Account,NgayCapNhat=SYSUTCDATETIME() WHERE MaQuyCach=@Id;
 END;
 COMMIT;SELECT @Id AS id;
 END TRY BEGIN CATCH IF @@TRANCOUNT>0 ROLLBACK;THROW;END CATCH
END;
GO
GRANT EXECUTE ON dbo.usp_PhanCongDiaDiemV2 TO salesbi_runtime;
GRANT EXECUTE ON dbo.usp_DocThongBaoCapHangV2 TO salesbi_runtime;
GRANT EXECUTE ON dbo.usp_QuyCachCapHangV2 TO salesbi_runtime;
GO

GO
-- ===== 025_ChuyenPhieuChoSangHaiCap.sql (consolidated) =====
-- Candidate adoption: only pending request IDs explicitly reviewed (1, 27).
-- No stock changes and no retroactive approval. Execute with final approved cutover.
IF @@TRANCOUNT=0 OR OBJECT_ID('dbo.QuyTrinhCapHang') IS NULL THROW 55800,'V2 schema and outer transaction required',1;
IF DB_NAME()<>N'QuanLyBanHangBI' AND DB_NAME() NOT LIKE N'SalesBI_WarehouseTest[_]%' THROW 55800,'Wrong target',1;
DECLARE @Id INT,@Employee INT,@Note NVARCHAR(500),@Transfer INT,@State VARCHAR(15),@Key VARCHAR(24),@Hash VARBINARY(32);
DECLARE adopt CURSOR LOCAL FAST_FORWARD FOR SELECT y.MaYeuCau,y.MaNhanVien,y.GhiChu,y.TrangThai,c.MaPhieuChuyen
 FROM dbo.YeuCauCapHang y WITH(UPDLOCK,HOLDLOCK) LEFT JOIN dbo.PhieuChuyenKho c ON c.MaYeuCau=y.MaYeuCau
 WHERE y.MaYeuCau IN(1,27) AND NOT EXISTS(SELECT 1 FROM dbo.QuyTrinhCapHang w WHERE w.MaYeuCau=y.MaYeuCau);
OPEN adopt;FETCH NEXT FROM adopt INTO @Id,@Employee,@Note,@State,@Transfer;
WHILE @@FETCH_STATUS=0 BEGIN
 IF @State<>'Submitted' OR EXISTS(SELECT 1 FROM dbo.PhieuChuyenKho WHERE MaYeuCau=@Id AND TrangThai<>'Draft')
  OR EXISTS(SELECT 1 FROM dbo.PhanBoLoChuyen WHERE MaYeuCau=@Id) THROW 55806,'Pending request changed; review adoption again',1;
 INSERT dbo.QuyTrinhCapHang(MaYeuCau,MaPhieuChuyen,TrangThai,LyDoBoSung) VALUES(@Id,@Transfer,'PendingManagerApproval',@Note);
 SET @Key=LEFT(CONVERT(VARCHAR(64),HASHBYTES('SHA2_256',CONCAT('AdoptV2:',@Id)),2),24);
 SET @Hash=HASHBYTES('SHA2_256',CONCAT('AdoptV2:',@Id));
 INSERT dbo.KhoaThaoTacKho(Khoa,HashDuLieu,MaChungTu,DoiTuong,HanhDong) VALUES(@Key,@Hash,@Id,'StockRequest','AdoptV2');
 INSERT dbo.SuKienCapHang(MaYeuCau,ThuTu,HanhDong,TrangThaiSau,MaNhanVien,VaiTroSnapshot,TenTaiKhoanSnapshot,HoTenSnapshot,LoaiTacNhan,NoiDung,KhoaThaoTac)
 VALUES(@Id,1,'AdoptV2','PendingManagerApproval',@Employee,'Migration',N'Migration',N'Chuyển quy trình','Migration',N'Giữ nguyên phiếu cũ; cần Quản lý chi nhánh xem xét, chưa phê duyệt.',@Key);
 FETCH NEXT FROM adopt INTO @Id,@Employee,@Note,@State,@Transfer;
END;CLOSE adopt;DEALLOCATE adopt;

GO
-- ===== 026_KiemKeVaDieuChinhTonKho.sql (consolidated) =====
-- Candidate 026: apply only after reviewed backup/restore and explicit main approval.
IF @@TRANCOUNT=0 THROW 55920,'Deployment transaction required',1;
IF DB_NAME()<>'QuanLyBanHangBI' AND DB_NAME() NOT LIKE 'SalesBI_WarehouseTest[_]%' THROW 55920,'Wrong database',1;
IF OBJECT_ID('dbo.KiemKeKho') IS NOT NULL THROW 55920,'Already installed',1;
CREATE TABLE dbo.KiemKeKho(
 MaKiemKe INT IDENTITY PRIMARY KEY,MaKho INT NOT NULL REFERENCES dbo.Kho(MaKho),
 MaNhanVien INT NOT NULL REFERENCES dbo.NhanVien(MaNhanVien),MaTaiKhoan INT NULL REFERENCES dbo.TaiKhoan(MaTaiKhoan),AdminCucBo BIT NOT NULL,
 LyDo NVARCHAR(300) NOT NULL,TrangThai VARCHAR(12) NOT NULL DEFAULT 'Submitted' CHECK(TrangThai IN('Submitted','Approved','Rejected')),
 KhoaTao VARCHAR(24) NOT NULL UNIQUE,HashTao VARBINARY(32) NOT NULL,
 NgayTao DATETIME2(0) NOT NULL DEFAULT SYSUTCDATETIME(),
 MaNhanVienDuyet INT NULL REFERENCES dbo.NhanVien(MaNhanVien),MaTaiKhoanDuyet INT NULL REFERENCES dbo.TaiKhoan(MaTaiKhoan),
 AdminDuyetCucBo BIT NULL,LyDoXuLy NVARCHAR(300) NULL,NgayXuLy DATETIME2(0) NULL,PhienBan ROWVERSION
);
CREATE TABLE dbo.ChiTietKiemKeKho(
 MaKiemKe INT NOT NULL REFERENCES dbo.KiemKeKho(MaKiemKe),MaLo INT NOT NULL REFERENCES dbo.LoHang(MaLo),
 MaSanPham INT NOT NULL REFERENCES dbo.SanPham(MaSanPham),TonLucDem INT NOT NULL CHECK(TonLucDem>=0),
 SoLuongThucTe INT NOT NULL CHECK(SoLuongThucTe>=0),DonViSnapshot NVARCHAR(30) NOT NULL,
 PRIMARY KEY(MaKiemKe,MaLo)
);
ALTER TABLE dbo.LichSuBienDongKho ADD MaKiemKe INT NULL REFERENCES dbo.KiemKeKho(MaKiemKe);
GO
ALTER TABLE dbo.LichSuBienDongKho DROP CONSTRAINT CK_Movement_Source,CK_Movement_Sign;
ALTER TABLE dbo.LichSuBienDongKho ADD CONSTRAINT CK_Movement_Source CHECK(
 (CASE WHEN MaPhieuNhap IS NULL THEN 0 ELSE 1 END)+(CASE WHEN MaDonHangBan IS NULL THEN 0 ELSE 1 END)+
 (CASE WHEN MaPhieuDieuChinh IS NULL THEN 0 ELSE 1 END)+(CASE WHEN MaPhieuChuyen IS NULL THEN 0 ELSE 1 END)+(CASE WHEN MaKiemKe IS NULL THEN 0 ELSE 1 END)=1),
 CONSTRAINT CK_Movement_Sign CHECK(
 (LoaiBienDong='PURCHASE_IN' AND SoLuongThayDoi>0 AND MaPhieuNhap IS NOT NULL) OR
 (LoaiBienDong='SALE_OUT' AND SoLuongThayDoi<0 AND MaDonHangBan IS NOT NULL) OR
 (LoaiBienDong='ADJUST_IN' AND SoLuongThayDoi>0 AND (MaPhieuDieuChinh IS NOT NULL OR MaKiemKe IS NOT NULL)) OR
 (LoaiBienDong='ADJUST_OUT' AND SoLuongThayDoi<0 AND (MaPhieuDieuChinh IS NOT NULL OR MaKiemKe IS NOT NULL)) OR
 (LoaiBienDong='TRANSFER_IN' AND SoLuongThayDoi>0 AND MaPhieuChuyen IS NOT NULL) OR
 (LoaiBienDong='TRANSFER_OUT' AND SoLuongThayDoi<0 AND MaPhieuChuyen IS NOT NULL));
CREATE UNIQUE INDEX UX_Movement_KiemKeLo ON dbo.LichSuBienDongKho(MaKiemKe,MaLo) WHERE MaKiemKe IS NOT NULL;
GO
CREATE OR ALTER PROCEDURE dbo.usp_KiemKeKho
 @Action VARCHAR(10),@TaiKhoan INT,@NhanVien INT,@Local BIT,@Kho INT=NULL,@Id INT=NULL,@Reason NVARCHAR(300),
 @Items NVARCHAR(MAX)=NULL,@Key VARCHAR(24)=NULL,@Version VARBINARY(8)=NULL
WITH EXECUTE AS OWNER
AS
BEGIN
 SET NOCOUNT ON;SET XACT_ABORT ON;
 BEGIN TRY
  BEGIN TRANSACTION;
  DECLARE @Role VARCHAR(30),@ActorKho INT,@Loai VARCHAR(10),@Lock INT;
  EXEC dbo.usp_DanhTinhCapHangV2 @TaiKhoan,@NhanVien,@Local,@Role OUTPUT,@ActorKho OUTPUT,@Loai OUTPUT;
  EXEC @Lock=sys.sp_getapplock @Resource='CapHang:Workflow',@LockMode='Exclusive',@LockOwner='Transaction',@LockTimeout=5000;
  IF @Lock<0 THROW 55924,'Concurrent stock update',1;
  IF NULLIF(LTRIM(RTRIM(@Reason)),N'') IS NULL THROW 55921,'Reason required',1;
  IF @Action='create'
  BEGIN
   IF @Key IS NULL OR LEN(@Key)<>24 OR ISJSON(@Items)<>1 THROW 55921,'Invalid data',1;
   DECLARE @Hash VARBINARY(32)=HASHBYTES('SHA2_256',CONCAT(@TaiKhoan,':',@NhanVien,':',@Local,':',@Kho,':',@Reason,':',@Items));
   SELECT @Id=MaKiemKe FROM dbo.KiemKeKho WITH(UPDLOCK,HOLDLOCK) WHERE KhoaTao=@Key;
   IF @Id IS NOT NULL BEGIN
    IF NOT EXISTS(SELECT 1 FROM dbo.KiemKeKho WHERE MaKiemKe=@Id AND HashTao=@Hash) THROW 55924,'Replay changed',1;
    COMMIT;SELECT @Id AS id;RETURN;
   END;
   IF NOT EXISTS(SELECT 1 FROM dbo.Kho WHERE MaKho=@Kho AND DangHoatDong=1) OR (@Role<>'Admin' AND @ActorKho<>@Kho) THROW 55922,'Warehouse forbidden',1;
   DECLARE @Lines TABLE(Lo INT,Qty INT,Book INT);
   INSERT @Lines SELECT TRY_CONVERT(INT,JSON_VALUE(value,'$.lotId')),TRY_CONVERT(INT,JSON_VALUE(value,'$.quantity')),TRY_CONVERT(INT,JSON_VALUE(value,'$.bookStock')) FROM OPENJSON(@Items);
   IF NOT EXISTS(SELECT 1 FROM @Lines) OR (SELECT COUNT(*) FROM @Lines)>100 OR EXISTS(SELECT 1 FROM @Lines WHERE Lo IS NULL OR Lo<1 OR Qty IS NULL OR Qty<0 OR Book IS NULL OR Book<0) OR EXISTS(SELECT Lo FROM @Lines GROUP BY Lo HAVING COUNT(*)>1) THROW 55921,'Invalid count lines',1;
   IF EXISTS(SELECT 1 FROM @Lines x LEFT JOIN dbo.TonKhoLo t WITH(UPDLOCK,HOLDLOCK) ON t.MaKho=@Kho AND t.MaLo=x.Lo WHERE t.MaLo IS NULL OR t.SoLuong<>x.Book) THROW 55921,'Count existing lots only',1;
   INSERT dbo.KiemKeKho(MaKho,MaNhanVien,MaTaiKhoan,AdminCucBo,LyDo,KhoaTao,HashTao) VALUES(@Kho,@NhanVien,@TaiKhoan,@Local,@Reason,@Key,@Hash);
   SET @Id=SCOPE_IDENTITY();
   INSERT dbo.ChiTietKiemKeKho SELECT @Id,t.MaLo,l.MaSanPham,t.SoLuong,x.Qty,d.DonViTinhSnapshot FROM @Lines x
    JOIN dbo.TonKhoLo t WITH(UPDLOCK,HOLDLOCK) ON t.MaKho=@Kho AND t.MaLo=x.Lo JOIN dbo.LoHang l ON l.MaLo=t.MaLo
    JOIN dbo.ChiTietPhieuNhap d ON d.MaChiTietPhieuNhap=l.MaChiTietPhieuNhap;
  END
  ELSE IF @Action IN('approve','reject')
  BEGIN
   DECLARE @Creator INT,@CreatorAccount INT,@CreatorLocal BIT,@State VARCHAR(12),@ActualVersion VARBINARY(8);
   SELECT @Kho=MaKho,@Creator=MaNhanVien,@CreatorAccount=MaTaiKhoan,@CreatorLocal=AdminCucBo,@State=TrangThai,@ActualVersion=PhienBan FROM dbo.KiemKeKho WITH(UPDLOCK,HOLDLOCK) WHERE MaKiemKe=@Id;
   IF @State IS NULL THROW 55923,'Not found',1;
   IF @Role NOT IN('Admin','StoreManager') OR (@Role<>'Admin' AND @ActorKho<>@Kho) THROW 55922,'Reviewer forbidden',1;
   IF @Creator=@NhanVien OR @CreatorAccount=@TaiKhoan OR (@CreatorLocal=1 AND @Local=1) THROW 55922,'Cannot self approve',1;
   IF @State<>'Submitted' OR @Version IS NULL OR @Version<>@ActualVersion THROW 55924,'State/version changed',1;
   IF @Action='approve'
   BEGIN
    DECLARE @Product INT,@Resource NVARCHAR(255);
    DECLARE products CURSOR LOCAL FAST_FORWARD FOR SELECT DISTINCT MaSanPham FROM dbo.ChiTietKiemKeKho WHERE MaKiemKe=@Id ORDER BY MaSanPham;
    OPEN products;FETCH NEXT FROM products INTO @Product;
    WHILE @@FETCH_STATUS=0 BEGIN
     SET @Resource=CONCAT('Stock:',@Kho,':',@Product);
     EXEC @Lock=sys.sp_getapplock @Resource=@Resource,@LockMode='Exclusive',@LockOwner='Transaction',@LockTimeout=5000;
     IF @Lock<0 THROW 55924,'Concurrent update',1;
     FETCH NEXT FROM products INTO @Product;
    END;
    CLOSE products;DEALLOCATE products;
    IF EXISTS(SELECT 1 FROM dbo.ChiTietKiemKeKho d JOIN dbo.TonKhoLo t WITH(UPDLOCK,HOLDLOCK) ON t.MaKho=@Kho AND t.MaLo=d.MaLo LEFT JOIN dbo.vw_GiuChoLo g ON g.MaKho=t.MaKho AND g.MaLo=t.MaLo
     WHERE d.MaKiemKe=@Id AND (t.SoLuong<>d.TonLucDem OR d.SoLuongThucTe<COALESCE(g.GiuCho,0))) THROW 55924,'Stock changed or held stock exceeds count; recount',1;
    UPDATE t SET SoLuong=d.SoLuongThucTe,NgayCapNhat=SYSUTCDATETIME() FROM dbo.TonKhoLo t JOIN dbo.ChiTietKiemKeKho d ON d.MaLo=t.MaLo WHERE t.MaKho=@Kho AND d.MaKiemKe=@Id;
    INSERT dbo.LichSuBienDongKho(MaKho,MaCuaHang,MaLo,MaSanPham,MaNhanVien,LoaiBienDong,SoLuongThayDoi,TonSauBienDong,MaKiemKe)
     SELECT @Kho,k.MaCuaHang,d.MaLo,d.MaSanPham,@NhanVien,CASE WHEN d.SoLuongThucTe>d.TonLucDem THEN 'ADJUST_IN' ELSE 'ADJUST_OUT' END,d.SoLuongThucTe-d.TonLucDem,d.SoLuongThucTe,@Id
     FROM dbo.ChiTietKiemKeKho d JOIN dbo.Kho k ON k.MaKho=@Kho WHERE d.MaKiemKe=@Id AND d.SoLuongThucTe<>d.TonLucDem;
   END;
   UPDATE dbo.KiemKeKho SET TrangThai=CASE WHEN @Action='approve' THEN 'Approved' ELSE 'Rejected' END,MaNhanVienDuyet=@NhanVien,MaTaiKhoanDuyet=@TaiKhoan,AdminDuyetCucBo=@Local,LyDoXuLy=@Reason,NgayXuLy=SYSUTCDATETIME() WHERE MaKiemKe=@Id;
  END
  ELSE THROW 55921,'Unknown action',1;
  COMMIT;SELECT @Id AS id;
 END TRY BEGIN CATCH IF @@TRANCOUNT>0 ROLLBACK;THROW;END CATCH;
END;
GO
GRANT SELECT ON dbo.KiemKeKho TO salesbi_runtime;
GRANT SELECT ON dbo.ChiTietKiemKeKho TO salesbi_runtime;
DENY INSERT,UPDATE,DELETE ON dbo.KiemKeKho TO salesbi_runtime;
DENY INSERT,UPDATE,DELETE ON dbo.ChiTietKiemKeKho TO salesbi_runtime;
GRANT EXECUTE ON dbo.usp_KiemKeKho TO salesbi_runtime;
DENY EXECUTE ON dbo.usp_DuyetDieuChinhKho TO salesbi_runtime;

GO
-- ===== 029_VaiTroKhoTong.sql (consolidated) =====
/*
  029: Add dedicated Central Warehouse roles (WarehouseManager, WarehouseStaff)
  and persist transfer valuation (TongGiaTri from allocated lot import costs).
  Additive migration. Existing active central assignments are migrated from
  StoreManager/Staff to WarehouseManager/WarehouseStaff.
*/
IF DB_NAME()<>N'QuanLyBanHangBI' AND DB_NAME() NOT LIKE N'SalesBI_WarehouseTest[_]%' AND DB_NAME() NOT LIKE N'SalesBI_HistoryDemo[_]%'
 THROW 56031,N'Sai database dich cho migration 029.',1;
IF @@TRANCOUNT=0 THROW 56031,N'Migration 029 can transaction bao ngoai.',1;
IF OBJECT_ID(N'dbo.usp_XacNhanPhieuNhapV2',N'P') IS NULL
 OR OBJECT_ID(N'dbo.usp_ThaoTacCapHangV2',N'P') IS NULL
 OR OBJECT_ID(N'dbo.usp_KiemKeKho',N'P') IS NULL
 THROW 56031,N'Can ap dung migration 028 va quy trinh cap hang truoc.',1;
IF COL_LENGTH(N'dbo.PhieuChuyenKho',N'TongGiaTri') IS NOT NULL
 THROW 56031,N'Migration 029 da duoc ap dung.',1;
GO

IF NOT EXISTS(SELECT 1 FROM dbo.VaiTro WITH(UPDLOCK,HOLDLOCK) WHERE KyHieuVaiTro='WarehouseManager')
 INSERT dbo.VaiTro(KyHieuVaiTro,TenVaiTro) VALUES('WarehouseManager',N'Quản lý kho tổng');
IF NOT EXISTS(SELECT 1 FROM dbo.VaiTro WITH(UPDLOCK,HOLDLOCK) WHERE KyHieuVaiTro='WarehouseStaff')
 INSERT dbo.VaiTro(KyHieuVaiTro,TenVaiTro) VALUES('WarehouseStaff',N'Nhân viên kho tổng');
GO

DECLARE @WMId INT=(SELECT MaVaiTro FROM dbo.VaiTro WHERE KyHieuVaiTro='WarehouseManager'),
        @WSId INT=(SELECT MaVaiTro FROM dbo.VaiTro WHERE KyHieuVaiTro='WarehouseStaff');
IF @WMId IS NULL OR @WSId IS NULL THROW 56031,N'Khong tao duoc vai tro kho tong.',1;

UPDATE t SET MaVaiTro=CASE WHEN v.KyHieuVaiTro='StoreManager' THEN @WMId ELSE @WSId END
 FROM dbo.TaiKhoan t
 JOIN dbo.VaiTro v ON v.MaVaiTro=t.MaVaiTro
 JOIN dbo.PhanCongKhoTong pc ON pc.MaTaiKhoan=t.MaTaiKhoan AND pc.DangHoatDong=1
 WHERE v.KyHieuVaiTro IN('StoreManager','Staff');

UPDATE n SET MaCuaHang=NULL
 FROM dbo.NhanVien n
 JOIN dbo.TaiKhoan t ON t.MaNhanVien=n.MaNhanVien
 JOIN dbo.VaiTro v ON v.MaVaiTro=t.MaVaiTro
 WHERE v.KyHieuVaiTro IN('WarehouseManager','WarehouseStaff') AND n.MaCuaHang IS NOT NULL;

INSERT dbo.QuyenKho(MaKho,MaTaiKhoan,HanhDong)
 SELECT pc.MaKho,pc.MaTaiKhoan,act.HanhDong
 FROM dbo.PhanCongKhoTong pc
 JOIN dbo.TaiKhoan t ON t.MaTaiKhoan=pc.MaTaiKhoan AND t.DangHoatDong=1
 JOIN dbo.VaiTro v ON v.MaVaiTro=t.MaVaiTro AND v.KyHieuVaiTro IN('WarehouseManager','WarehouseStaff')
 CROSS JOIN (VALUES('Read'),('Purchase'),('Transfer')) AS act(HanhDong)
 WHERE pc.DangHoatDong=1
  AND NOT EXISTS(SELECT 1 FROM dbo.QuyenKho q WHERE q.MaKho=pc.MaKho AND q.MaTaiKhoan=pc.MaTaiKhoan AND q.HanhDong=act.HanhDong);
GO

DECLARE @RoleCheck SYSNAME=(
 SELECT TOP(1) name FROM sys.check_constraints
 WHERE parent_object_id=OBJECT_ID(N'dbo.SuKienCapHang') AND definition LIKE N'%VaiTroSnapshot%'
);
IF @RoleCheck IS NOT NULL
BEGIN
 DECLARE @DropRoleCheck NVARCHAR(300)=N'ALTER TABLE dbo.SuKienCapHang DROP CONSTRAINT '+QUOTENAME(@RoleCheck);
 EXEC(@DropRoleCheck);
END;
ALTER TABLE dbo.SuKienCapHang ADD CONSTRAINT CK_SuKienCapHang_VaiTro
 CHECK(VaiTroSnapshot IN('Admin','StoreManager','Staff','WarehouseManager','WarehouseStaff','Migration'));
GO

ALTER TABLE dbo.PhieuChuyenKho ADD TongGiaTri DECIMAL(18,2) NOT NULL CONSTRAINT DF_PhieuChuyenKho_TongGiaTri DEFAULT (0);
GO

UPDATE h SET TongGiaTri=COALESCE(x.TotalCost,0)
 FROM dbo.PhieuChuyenKho h
 OUTER APPLY(
  SELECT SUM(CONVERT(DECIMAL(18,2),b.SoLuong)*d.DonGiaNhap) AS TotalCost
  FROM dbo.PhanBoLoChuyen b
  JOIN dbo.LoHang l ON l.MaLo=b.MaLo
  JOIN dbo.ChiTietPhieuNhap d ON d.MaChiTietPhieuNhap=l.MaChiTietPhieuNhap
  WHERE b.MaPhieuChuyen=h.MaPhieuChuyen
 ) x;
GO

CREATE OR ALTER PROCEDURE dbo.usp_KiemTraQuyenNhapKho
 @MaKho INT,@MaTaiKhoan INT=NULL,@AdminCucBo BIT=0
AS
BEGIN
 SET NOCOUNT ON;
 IF NOT EXISTS(SELECT 1 FROM dbo.Kho WHERE MaKho=@MaKho AND LoaiKho='Central' AND DangHoatDong=1)
  THROW 55101,N'Kho tong khong hop le.',1;
 IF @AdminCucBo=1 AND @MaTaiKhoan IS NULL RETURN;
 IF NOT EXISTS(SELECT 1 FROM dbo.TaiKhoan a JOIN dbo.VaiTro v ON v.MaVaiTro=a.MaVaiTro
  JOIN dbo.NhanVien n ON n.MaNhanVien=a.MaNhanVien
  WHERE a.MaTaiKhoan=@MaTaiKhoan AND a.DangHoatDong=1 AND n.DangHoatDong=1
  AND (v.KyHieuVaiTro='Admin' OR (v.KyHieuVaiTro IN('WarehouseManager','WarehouseStaff') AND (
   EXISTS(SELECT 1 FROM dbo.PhanCongKhoTong pc WHERE pc.MaTaiKhoan=a.MaTaiKhoan AND pc.MaKho=@MaKho AND pc.DangHoatDong=1)
   OR EXISTS(SELECT 1 FROM dbo.QuyenKho q WHERE q.MaTaiKhoan=a.MaTaiKhoan AND q.MaKho=@MaKho AND q.HanhDong='Purchase')
  ))))
  THROW 55102,N'Khong co quyen nhap tai kho nay.',1;
END;
GO

CREATE OR ALTER PROCEDURE dbo.usp_XacNhanPhieuNhapV2
 @MaPhieuNhap INT,@MaTaiKhoan INT=NULL,@AdminCucBo BIT=0,
 @PhienBan BINARY(8)=NULL,@KhoaThaoTac VARCHAR(24)=NULL,@Huy BIT=0
AS
BEGIN
 SET NOCOUNT ON; SET XACT_ABORT ON;
 BEGIN TRY
  BEGIN TRANSACTION;
  DECLARE @Kho INT,@TrangThai VARCHAR(15),@NguoiLap INT,@TaiKhoanLap INT,
          @VaiTro VARCHAR(30),@NhanVien INT,@Admin BIT=0;
  SELECT @Kho=MaKho,@TrangThai=TrangThai,@NguoiLap=MaNhanVien,@TaiKhoanLap=MaTaiKhoan
   FROM dbo.PhieuNhapHang WITH(UPDLOCK,HOLDLOCK) WHERE MaPhieuNhap=@MaPhieuNhap;
  IF @Kho IS NULL THROW 56028,N'Khong tim thay phieu nhap.',1;
  IF @AdminCucBo=1 AND @MaTaiKhoan IS NULL SET @Admin=1;
  ELSE
  BEGIN
   SELECT @VaiTro=v.KyHieuVaiTro,@NhanVien=a.MaNhanVien
    FROM dbo.TaiKhoan a JOIN dbo.VaiTro v ON v.MaVaiTro=a.MaVaiTro
    JOIN dbo.NhanVien n ON n.MaNhanVien=a.MaNhanVien
    WHERE a.MaTaiKhoan=@MaTaiKhoan AND a.DangHoatDong=1 AND n.DangHoatDong=1;
   IF @VaiTro='Admin' SET @Admin=1;
   IF @VaiTro IS NULL OR @VaiTro NOT IN('WarehouseManager','Admin') THROW 56029,N'Chi quan ly kho tong moi duoc xac nhan.',1;
   IF @VaiTro<>'Admin' AND NOT EXISTS(
    SELECT 1 FROM dbo.PhanCongKhoTong p WHERE p.MaTaiKhoan=@MaTaiKhoan AND p.MaKho=@Kho AND p.DangHoatDong=1
   ) THROW 56029,N'Quan ly khong duoc phan cong tai kho tong nay.',1;
   IF @TaiKhoanLap=@MaTaiKhoan OR @NguoiLap=@NhanVien THROW 56030,N'Nguoi lap khong duoc tu xac nhan.',1;
  END;
  EXEC dbo.usp_XacNhanPhieuNhap @MaPhieuNhap,@MaTaiKhoan,@AdminCucBo,@PhienBan,@KhoaThaoTac,@Huy;
  IF @Huy=0 AND @TrangThai='Draft'
   UPDATE dbo.PhieuNhapHang SET MaTaiKhoanXacNhan=@MaTaiKhoan,MaNhanVienXacNhan=@NhanVien
    WHERE MaPhieuNhap=@MaPhieuNhap AND TrangThai='Confirmed';
  COMMIT;
 END TRY
 BEGIN CATCH
  IF @@TRANCOUNT>0 ROLLBACK; THROW;
 END CATCH
END;
GO

CREATE OR ALTER PROCEDURE dbo.usp_KiemTraQuyenCapHang
 @MaKho INT,@HanhDong VARCHAR(20),@MaNhanVien INT,@MaTaiKhoan INT=NULL,@AdminCucBo BIT=0
AS
BEGIN
 SET NOCOUNT ON;
 DECLARE @Loai VARCHAR(10),@CuaHang INT,@VaiTro VARCHAR(30),@CuaHangNguoiDung INT,@NhanVienTaiKhoan INT;
 SELECT @Loai=k.LoaiKho,@CuaHang=k.MaCuaHang FROM dbo.Kho k LEFT JOIN dbo.CuaHang c ON c.MaCuaHang=k.MaCuaHang
  WHERE k.MaKho=@MaKho AND k.DangHoatDong=1 AND (k.LoaiKho='Central' OR c.DangHoatDong=1);
 IF @Loai IS NULL OR (@HanhDong='Transfer' AND @Loai<>'Central') OR (@HanhDong IN('Request','Receive') AND @Loai<>'Branch')
  THROW 55201,N'Kho khong hop le.',1;
 SELECT @VaiTro=v.KyHieuVaiTro,@CuaHangNguoiDung=n.MaCuaHang,@NhanVienTaiKhoan=n.MaNhanVien
 FROM dbo.TaiKhoan a JOIN dbo.VaiTro v ON v.MaVaiTro=a.MaVaiTro JOIN dbo.NhanVien n ON n.MaNhanVien=a.MaNhanVien
 WHERE a.MaTaiKhoan=@MaTaiKhoan AND a.DangHoatDong=1 AND n.DangHoatDong=1;
 DECLARE @DuocPhep BIT=0;
 IF (@AdminCucBo=1 AND @MaTaiKhoan IS NULL) OR @VaiTro='Admin' SET @DuocPhep=1;
 ELSE IF @NhanVienTaiKhoan=@MaNhanVien AND (
  (@HanhDong='Request' AND @VaiTro IN('Staff','StoreManager') AND @CuaHangNguoiDung=@CuaHang) OR
  (@HanhDong='Receive' AND @CuaHangNguoiDung=@CuaHang AND (@VaiTro='StoreManager' OR (@VaiTro='Staff' AND EXISTS(SELECT 1 FROM dbo.QuyenKho WHERE MaKho=@MaKho AND MaTaiKhoan=@MaTaiKhoan AND HanhDong='Receive')))) OR
  (@HanhDong='Transfer' AND @Loai='Central' AND @VaiTro IN('WarehouseManager','WarehouseStaff') AND (
   EXISTS(SELECT 1 FROM dbo.PhanCongKhoTong WHERE MaTaiKhoan=@MaTaiKhoan AND MaKho=@MaKho AND DangHoatDong=1)
   OR EXISTS(SELECT 1 FROM dbo.QuyenKho WHERE MaKho=@MaKho AND MaTaiKhoan=@MaTaiKhoan AND HanhDong='Transfer')))) SET @DuocPhep=1;
 IF @DuocPhep=0 THROW 55203,N'Khong co quyen thao tac kho.',1;
 IF NOT EXISTS(SELECT 1 FROM dbo.NhanVien WHERE MaNhanVien=@MaNhanVien AND DangHoatDong=1 AND (@Loai='Central' OR MaCuaHang=@CuaHang))
  THROW 55202,N'Chon nhan vien thuc te tai kho/chi nhanh.',1;
END;
GO

CREATE OR ALTER PROCEDURE dbo.usp_ThaoTacPhieuChuyenKho
 @MaPhieuChuyen INT,@HanhDong VARCHAR(20),@PhienBan BINARY(8),@Khoa VARCHAR(24),@MaNhanVien INT,
 @DuLieu NVARCHAR(MAX)=N'[]',@LyDo NVARCHAR(1000)=N'',@BangChung NVARCHAR(1000)=N'',@MaTaiKhoan INT=NULL,@AdminCucBo BIT=0
AS
BEGIN
 SET NOCOUNT ON; SET XACT_ABORT ON;
 BEGIN TRY
  BEGIN TRANSACTION;
  DECLARE @Hash VARBINARY(32)=HASHBYTES('SHA2_256',CONCAT('Transfer|',@MaPhieuChuyen,'|',@HanhDong,'|',CONVERT(VARCHAR(16),@PhienBan,2),'|',@MaNhanVien,'|',COALESCE(@MaTaiKhoan,0),'|',@DuLieu,'|',@LyDo,'|',@BangChung)),@DaXuLy BIT,@Id INT=@MaPhieuChuyen;
  EXEC dbo.usp_BatDauCapHang @Khoa,@Hash,@Id OUTPUT,@DaXuLy OUTPUT;
  DECLARE @Nguon INT,@Dich INT,@YeuCau INT,@TrangThai VARCHAR(15),@Version BINARY(8),@CuaHang INT;
  SELECT @Nguon=MaKhoNguon,@Dich=MaKhoDich,@YeuCau=MaYeuCau,@TrangThai=TrangThai,@Version=PhienBan
   FROM dbo.PhieuChuyenKho WITH(UPDLOCK,HOLDLOCK) WHERE MaPhieuChuyen=@MaPhieuChuyen;
  IF @Nguon IS NULL THROW 55207,N'Khong tim thay phieu chuyen.',1;
  DECLARE @KhoQuyen INT=CASE WHEN @HanhDong IN('Receive','Incident') THEN @Dich ELSE @Nguon END;
  DECLARE @Quyen VARCHAR(20)=CASE WHEN @HanhDong IN('Receive','Incident') THEN 'Receive' ELSE 'Transfer' END;
  EXEC dbo.usp_KiemTraQuyenCapHang @KhoQuyen,@Quyen,@MaNhanVien,@MaTaiKhoan,@AdminCucBo;
  IF @DaXuLy=1 BEGIN COMMIT; RETURN; END;
  IF @PhienBan IS NULL OR @Version<>@PhienBan THROW 55206,N'Phieu chuyen da thay doi.',1;
  IF @HanhDong='Approve' AND @TrangThai='Draft'
  BEGIN
   IF NOT EXISTS(SELECT 1 FROM dbo.YeuCauCapHang WHERE MaYeuCau=@YeuCau AND TrangThai='Submitted') THROW 55206,N'Yeu cau khong con cho duyet.',1;
   IF NOT EXISTS(SELECT 1 FROM dbo.Kho k JOIN dbo.CuaHang c ON c.MaCuaHang=k.MaCuaHang WHERE k.MaKho=@Dich AND k.LoaiKho='Branch' AND k.DangHoatDong=1 AND c.DangHoatDong=1) THROW 55201,N'Kho dich khong hoat dong.',1;
   IF EXISTS(SELECT 1 FROM dbo.ChiTietYeuCauCapHang d JOIN dbo.SanPham p ON p.MaSanPham=d.MaSanPham WHERE d.MaYeuCau=@YeuCau AND (p.DangHoatDong=0 OR NULLIF(LTRIM(RTRIM(p.DonViTinh)),N'') IS NULL OR p.DonViTinh<>d.DonViTinh)) THROW 55204,N'San pham/don vi da thay doi.',1;
   DECLARE @Dong INT,@SanPham INT,@Can INT,@Lo INT,@Co INT,@Lay INT,@Lock INT,@Resource NVARCHAR(255);
   DECLARE cap CURSOR LOCAL FAST_FORWARD FOR SELECT MaDongYeuCau,MaSanPham,SoLuong FROM dbo.ChiTietYeuCauCapHang WHERE MaYeuCau=@YeuCau ORDER BY MaSanPham;
   OPEN cap; FETCH NEXT FROM cap INTO @Dong,@SanPham,@Can;
   WHILE @@FETCH_STATUS=0
   BEGIN
    SET @Resource=CONCAT('Stock:',@Nguon,':',@SanPham);
    EXEC @Lock=sys.sp_getapplock @Resource=@Resource,@LockMode='Exclusive',@LockOwner='Transaction',@LockTimeout=5000;
    IF @Lock<0 THROW 55109,N'Kho dang duoc cap nhat.',1;
    WHILE @Can>0
    BEGIN
     SET @Lo=NULL;
     SELECT TOP(1) @Lo=t.MaLo,@Co=CONVERT(INT,CONVERT(BIGINT,t.SoLuong)-COALESCE(r.GiuCho,0))
      FROM dbo.TonKhoLo t WITH(UPDLOCK,HOLDLOCK) JOIN dbo.LoHang l ON l.MaLo=t.MaLo
      JOIN dbo.ChiTietPhieuNhap d ON d.MaChiTietPhieuNhap=l.MaChiTietPhieuNhap
      LEFT JOIN dbo.vw_GiuChoLo r ON r.MaKho=t.MaKho AND r.MaLo=t.MaLo
      WHERE t.MaKho=@Nguon AND l.MaSanPham=@SanPham AND CONVERT(BIGINT,t.SoLuong)>COALESCE(r.GiuCho,0)
       AND d.HanSuDung>=CONVERT(DATE,DATEADD(HOUR,7,SYSUTCDATETIME()))
       AND NOT EXISTS(SELECT 1 FROM dbo.PhanBoLoChuyen a WHERE a.MaPhieuChuyen=@MaPhieuChuyen AND a.MaLo=t.MaLo)
      ORDER BY d.HanSuDung,t.MaLo;
     IF @Lo IS NULL THROW 55208,N'Khong du ton kha dung con han de giu cho toan bo yeu cau.',1;
     SET @Lay=CASE WHEN @Co<@Can THEN @Co ELSE @Can END;
     INSERT dbo.PhanBoLoChuyen(MaPhieuChuyen,MaYeuCau,MaDongYeuCau,MaKhoNguon,MaSanPham,MaLo,SoLuong)
      VALUES(@MaPhieuChuyen,@YeuCau,@Dong,@Nguon,@SanPham,@Lo,@Lay);
     IF (SELECT COUNT(*) FROM dbo.PhanBoLoChuyen WHERE MaPhieuChuyen=@MaPhieuChuyen)>500 THROW 55204,N'Phieu vuot 500 phan bo lo. Can tach yeu cau.',1;
     SET @Can=@Can-@Lay;
    END;
    FETCH NEXT FROM cap INTO @Dong,@SanPham,@Can;
   END;
   CLOSE cap; DEALLOCATE cap;
   IF NOT EXISTS(SELECT 1 FROM dbo.PhanBoLoChuyen WHERE MaPhieuChuyen=@MaPhieuChuyen) THROW 55204,N'Phieu chua co san pham.',1;
   UPDATE dbo.PhieuChuyenKho SET TrangThai='Approved',TongGiaTri=COALESCE((
     SELECT SUM(CONVERT(DECIMAL(18,2),b.SoLuong)*d.DonGiaNhap)
     FROM dbo.PhanBoLoChuyen b JOIN dbo.LoHang l ON l.MaLo=b.MaLo JOIN dbo.ChiTietPhieuNhap d ON d.MaChiTietPhieuNhap=l.MaChiTietPhieuNhap
     WHERE b.MaPhieuChuyen=@MaPhieuChuyen
   ),0) WHERE MaPhieuChuyen=@MaPhieuChuyen;
   UPDATE dbo.YeuCauCapHang SET TrangThai='Approved' WHERE MaYeuCau=@YeuCau;
  END
  ELSE IF @HanhDong='Dispatch' AND @TrangThai='Approved'
  BEGIN
   IF EXISTS(SELECT 1 FROM dbo.PhanBoLoChuyen b JOIN dbo.LoHang l ON l.MaLo=b.MaLo JOIN dbo.ChiTietPhieuNhap d ON d.MaChiTietPhieuNhap=l.MaChiTietPhieuNhap
    WHERE b.MaPhieuChuyen=@MaPhieuChuyen AND d.HanSuDung<CONVERT(DATE,DATEADD(HOUR,7,SYSUTCDATETIME()))) THROW 55209,N'Lo da het han. Can xu ly truoc khi giao.',1;
   UPDATE dbo.PhieuChuyenKho SET TrangThai='Shipping',NgayGiao=SYSUTCDATETIME() WHERE MaPhieuChuyen=@MaPhieuChuyen;
  END
  ELSE IF @HanhDong='Cancel' AND @TrangThai IN('Draft','Approved') AND LEN(LTRIM(RTRIM(@LyDo)))>0
  BEGIN
   UPDATE dbo.PhieuChuyenKho SET TrangThai='Cancelled' WHERE MaPhieuChuyen=@MaPhieuChuyen;
   UPDATE dbo.YeuCauCapHang SET TrangThai='Cancelled' WHERE MaYeuCau=@YeuCau;
  END
  ELSE IF @HanhDong IN('Receive','Incident') AND @TrangThai='Shipping'
  BEGIN
   IF ISJSON(@DuLieu)<>1 THROW 55204,N'Du lieu kiem nhan khong hop le.',1;
   DECLARE @ThucNhan TABLE(MaLo INT PRIMARY KEY,MaSanPham INT,SoLuong INT,SoLuongHong INT);
   INSERT @ThucNhan SELECT lotId,productId,quantity,damagedQuantity FROM OPENJSON(@DuLieu) WITH(lotId INT,productId INT,quantity INT,damagedQuantity INT);
   IF (SELECT COUNT(*) FROM @ThucNhan) NOT BETWEEN 1 AND 500 OR EXISTS(SELECT 1 FROM @ThucNhan WHERE MaSanPham IS NULL OR SoLuong IS NULL OR SoLuong<0 OR SoLuongHong IS NULL OR SoLuongHong<0 OR SoLuongHong>SoLuong) THROW 55204,N'So luong kiem nhan khong hop le.',1;
   IF @HanhDong='Incident'
   BEGIN
    IF LEN(LTRIM(RTRIM(@LyDo)))=0 THROW 55204,N'Can mo ta su co.',1;
    INSERT dbo.SuCoNhanHang(MaPhieuChuyen,MoTa,DuLieuKiemNhan,BangChung) VALUES(@MaPhieuChuyen,@LyDo,@DuLieu,@BangChung);
    UPDATE dbo.PhieuChuyenKho SET TrangThai='Incident' WHERE MaPhieuChuyen=@MaPhieuChuyen;
   END
   ELSE
   BEGIN
    IF EXISTS(SELECT 1 FROM dbo.SuCoNhanHang WHERE MaPhieuChuyen=@MaPhieuChuyen AND DaXuLy=0) THROW 55209,N'Con su co chua xu ly.',1;
    IF EXISTS(SELECT 1 FROM dbo.PhanBoLoChuyen b FULL OUTER JOIN @ThucNhan n ON n.MaLo=b.MaLo AND b.MaPhieuChuyen=@MaPhieuChuyen
      WHERE (b.MaPhieuChuyen=@MaPhieuChuyen OR n.MaLo IS NOT NULL) AND
       (b.MaPhieuChuyen IS NULL OR b.MaPhieuChuyen<>@MaPhieuChuyen OR n.MaLo IS NULL OR b.MaSanPham<>n.MaSanPham OR b.SoLuong<>n.SoLuong OR n.SoLuongHong<>0))
     THROW 55209,N'Hang thuc nhan chua khop toan bo phan bo. Hay ghi su co.',1;
    IF EXISTS(SELECT 1 FROM dbo.PhanBoLoChuyen b JOIN dbo.LoHang l ON l.MaLo=b.MaLo JOIN dbo.ChiTietPhieuNhap d ON d.MaChiTietPhieuNhap=l.MaChiTietPhieuNhap JOIN dbo.SanPham p ON p.MaSanPham=b.MaSanPham
      JOIN dbo.ChiTietYeuCauCapHang y ON y.MaDongYeuCau=b.MaDongYeuCau WHERE b.MaPhieuChuyen=@MaPhieuChuyen AND
      (d.HanSuDung IS NULL OR d.HanSuDung<CONVERT(DATE,DATEADD(HOUR,7,SYSUTCDATETIME())) OR p.DangHoatDong=0 OR NULLIF(LTRIM(RTRIM(p.DonViTinh)),N'') IS NULL OR p.DonViTinh<>y.DonViTinh OR p.DonViTinh<>d.DonViTinhSnapshot)) THROW 55209,N'Lo/san pham/don vi chua du dieu kien nhan. Hay ghi su co.',1;
    SELECT @CuaHang=MaCuaHang FROM dbo.Kho WHERE MaKho=@Dich AND LoaiKho='Branch' AND DangHoatDong=1;
    IF @CuaHang IS NULL THROW 55201,N'Kho dich khong hoat dong.',1;
    DECLARE @KhoLock INT,@SpLock INT;
    DECLARE khoa CURSOR LOCAL FAST_FORWARD FOR SELECT k.MaKho,d.MaSanPham FROM dbo.Kho k CROSS JOIN dbo.ChiTietYeuCauCapHang d WHERE k.MaKho IN(@Nguon,@Dich) AND d.MaYeuCau=@YeuCau ORDER BY k.MaKho,d.MaSanPham;
    OPEN khoa; FETCH NEXT FROM khoa INTO @KhoLock,@SpLock;
    WHILE @@FETCH_STATUS=0
    BEGIN
     SET @Resource=CONCAT('Stock:',@KhoLock,':',@SpLock);
     EXEC @Lock=sys.sp_getapplock @Resource=@Resource,@LockMode='Exclusive',@LockOwner='Transaction',@LockTimeout=5000;
     IF @Lock<0 THROW 55109,N'Kho dang duoc cap nhat.',1;
     FETCH NEXT FROM khoa INTO @KhoLock,@SpLock;
    END;
    CLOSE khoa; DEALLOCATE khoa;
    IF EXISTS(SELECT 1 FROM dbo.PhanBoLoChuyen b JOIN dbo.TonKhoLo t WITH(UPDLOCK,HOLDLOCK) ON t.MaKho=b.MaKhoNguon AND t.MaLo=b.MaLo JOIN dbo.vw_GiuChoLo r ON r.MaKho=t.MaKho AND r.MaLo=t.MaLo WHERE b.MaPhieuChuyen=@MaPhieuChuyen AND (t.SoLuong<r.GiuCho OR t.SoLuong<b.SoLuong)) THROW 55208,N'Ton/giu cho khong nhat quan.',1;
    IF EXISTS(SELECT 1 FROM dbo.ChiTietYeuCauCapHang d JOIN dbo.vw_TonKhoTheoKho t ON t.MaSanPham=d.MaSanPham AND t.MaKho=@Dich WHERE d.MaYeuCau=@YeuCau AND t.TonGhiSo+d.SoLuong>2147483647) THROW 55204,N'Ton dich vuot gioi han so luong.',1;
    DECLARE @TonNguon INT,@TonDich INT;
    DECLARE nhan CURSOR LOCAL FAST_FORWARD FOR SELECT MaLo,MaSanPham,SoLuong FROM dbo.PhanBoLoChuyen WHERE MaPhieuChuyen=@MaPhieuChuyen ORDER BY MaSanPham,MaLo;
    OPEN nhan; FETCH NEXT FROM nhan INTO @Lo,@SanPham,@Lay;
    WHILE @@FETCH_STATUS=0
    BEGIN
     SELECT @TonNguon=SoLuong FROM dbo.TonKhoLo WITH(UPDLOCK,HOLDLOCK) WHERE MaKho=@Nguon AND MaLo=@Lo;
     SET @TonDich=NULL;
     SELECT @TonDich=SoLuong FROM dbo.TonKhoLo WITH(UPDLOCK,HOLDLOCK) WHERE MaKho=@Dich AND MaLo=@Lo;
     UPDATE dbo.TonKhoLo SET SoLuong=SoLuong-@Lay,NgayCapNhat=SYSUTCDATETIME() WHERE MaKho=@Nguon AND MaLo=@Lo;
     IF @TonDich IS NULL
     BEGIN
      SET @TonDich=0;
      INSERT dbo.TonKhoLo(MaKho,MaLo,SoLuong) VALUES(@Dich,@Lo,@Lay);
     END
     ELSE UPDATE dbo.TonKhoLo SET SoLuong=SoLuong+@Lay,NgayCapNhat=SYSUTCDATETIME() WHERE MaKho=@Dich AND MaLo=@Lo;
     INSERT dbo.LichSuBienDongKho(MaKho,MaLo,MaCuaHang,MaSanPham,MaNhanVien,LoaiBienDong,SoLuongThayDoi,TonSauBienDong,MaPhieuChuyen)
      VALUES(@Nguon,@Lo,NULL,@SanPham,@MaNhanVien,'TRANSFER_OUT',-@Lay,@TonNguon-@Lay,@MaPhieuChuyen),
            (@Dich,@Lo,@CuaHang,@SanPham,@MaNhanVien,'TRANSFER_IN',@Lay,@TonDich+@Lay,@MaPhieuChuyen);
     FETCH NEXT FROM nhan INTO @Lo,@SanPham,@Lay;
    END;
    CLOSE nhan; DEALLOCATE nhan;
    IF (SELECT COALESCE(SUM(CONVERT(BIGINT,SoLuongThayDoi)),0) FROM dbo.LichSuBienDongKho WHERE MaPhieuChuyen=@MaPhieuChuyen)<>0 THROW 55209,N'Chenh lech bien dong chuyen noi bo.',1;
    UPDATE dbo.PhieuChuyenKho SET TrangThai='Received',NgayNhan=SYSUTCDATETIME(),MaNhanVienNhan=@MaNhanVien WHERE MaPhieuChuyen=@MaPhieuChuyen;
    UPDATE dbo.YeuCauCapHang SET TrangThai='Fulfilled' WHERE MaYeuCau=@YeuCau;
   END;
  END
  ELSE IF @HanhDong='Resolve' AND @TrangThai='Incident' AND LEN(LTRIM(RTRIM(@LyDo)))>0
  BEGIN
   UPDATE dbo.SuCoNhanHang SET DaXuLy=1,KetQuaXuLy=@LyDo,BangChungXuLy=@BangChung,NgayXuLy=SYSUTCDATETIME() WHERE MaPhieuChuyen=@MaPhieuChuyen AND DaXuLy=0;
   UPDATE dbo.PhieuChuyenKho SET TrangThai='Shipping' WHERE MaPhieuChuyen=@MaPhieuChuyen;
  END
  ELSE THROW 55206,N'Trang thai/ly do khong cho phep thao tac nay.',1;
  DECLARE @Moi VARCHAR(15)=(SELECT TrangThai FROM dbo.PhieuChuyenKho WHERE MaPhieuChuyen=@MaPhieuChuyen);
  DECLARE @Audit NVARCHAR(2000)=LEFT(CONCAT(@TrangThai,N' -> ',@Moi,N' ',@LyDo,N' ',@BangChung),2000);
  EXEC dbo.usp_KetThucCapHang @Khoa,@Hash,@MaPhieuChuyen,'Transfer',@HanhDong,@MaNhanVien,@MaTaiKhoan,@AdminCucBo,@Audit;
  COMMIT;
 END TRY
 BEGIN CATCH
  IF @@TRANCOUNT>0 ROLLBACK; THROW;
 END CATCH
END;
GO

CREATE OR ALTER PROCEDURE dbo.usp_DanhTinhCapHangV2
 @TaiKhoan INT,@NhanVien INT,@Local BIT,@VaiTro VARCHAR(30) OUTPUT,@Kho INT OUTPUT,@Loai VARCHAR(10) OUTPUT
AS
BEGIN
 SET NOCOUNT ON;
 SET @VaiTro=NULL;SET @Kho=NULL;SET @Loai=NULL;
 IF @Local=1 AND @TaiKhoan IS NULL BEGIN
  IF NOT EXISTS(SELECT 1 FROM dbo.NhanVien WHERE MaNhanVien=@NhanVien AND DangHoatDong=1) THROW 55803,'Select an active actual employee',1;
  SET @VaiTro='Admin';RETURN;
 END;
 IF @Local=1 THROW 55803,'Invalid actor',1;
 SELECT @VaiTro=v.KyHieuVaiTro,@Kho=COALESCE(pc.MaKho,k.MaKho),@Loai=CASE WHEN pc.MaKho IS NOT NULL THEN 'Central' ELSE 'Branch' END
 FROM dbo.TaiKhoan a JOIN dbo.NhanVien n ON n.MaNhanVien=a.MaNhanVien JOIN dbo.VaiTro v ON v.MaVaiTro=a.MaVaiTro
 LEFT JOIN dbo.PhanCongKhoTong pc ON pc.MaTaiKhoan=a.MaTaiKhoan AND pc.DangHoatDong=1
 LEFT JOIN dbo.Kho k ON k.MaCuaHang=n.MaCuaHang AND k.LoaiKho='Branch' AND k.DangHoatDong=1
 LEFT JOIN dbo.CuaHang c ON c.MaCuaHang=n.MaCuaHang
 WHERE a.MaTaiKhoan=@TaiKhoan AND a.DangHoatDong=1 AND n.DangHoatDong=1
 AND (n.MaNhanVien=@NhanVien OR v.KyHieuVaiTro='Admin')
 AND (
  v.KyHieuVaiTro='Admin'
  OR (v.KyHieuVaiTro IN('WarehouseManager','WarehouseStaff') AND pc.MaKho IS NOT NULL)
  OR (v.KyHieuVaiTro IN('StoreManager','Staff') AND pc.MaKho IS NULL AND c.DangHoatDong=1)
 );
 IF @VaiTro IS NULL OR @VaiTro NOT IN('Admin','StoreManager','Staff','WarehouseManager','WarehouseStaff') THROW 55803,'Actor unavailable',1;
 IF @VaiTro<>'Admin' AND (@Kho IS NULL OR NOT EXISTS(SELECT 1 FROM dbo.Kho WHERE MaKho=@Kho AND DangHoatDong=1)) THROW 55803,'Work location unavailable',1;
END;
GO

CREATE OR ALTER PROCEDURE dbo.usp_SuKienCapHangV2
 @Id INT,@Action VARCHAR(20),@Before VARCHAR(30),@After VARCHAR(30),@Key VARCHAR(24),@Hash VARBINARY(32),
 @Account INT,@Employee INT,@Local BIT,@Role VARCHAR(30),@Reason NVARCHAR(1000),@Data NVARCHAR(MAX)=NULL
AS
BEGIN
 SET NOCOUNT ON;
 EXEC dbo.usp_KetThucCapHang @Key,@Hash,@Id,'StockRequest',@Action,@Employee,@Account,@Local,@Reason;
 DECLARE @Seq INT=(SELECT COALESCE(MAX(ThuTu),0)+1 FROM dbo.SuKienCapHang WITH(UPDLOCK,HOLDLOCK) WHERE MaYeuCau=@Id);
 INSERT dbo.SuKienCapHang(MaYeuCau,ThuTu,HanhDong,TrangThaiTruoc,TrangThaiSau,MaTaiKhoan,MaNhanVien,VaiTroSnapshot,TenTaiKhoanSnapshot,HoTenSnapshot,LoaiTacNhan,NoiDung,DuLieuSnapshot,KhoaThaoTac)
 SELECT @Id,@Seq,@Action,@Before,@After,@Account,COALESCE(a.MaNhanVien,@Employee),@Role,COALESCE(a.TenDangNhap,N'LocalAdmin'),
 CASE WHEN @Local=1 THEN N'Admin cục bộ' ELSE actorName.HoTen END,CASE WHEN @Local=1 THEN 'LocalAdmin' ELSE 'Account' END,@Reason,@Data,@Key
 FROM dbo.NhanVien n LEFT JOIN dbo.TaiKhoan a ON a.MaTaiKhoan=@Account LEFT JOIN dbo.NhanVien actorName ON actorName.MaNhanVien=a.MaNhanVien WHERE n.MaNhanVien=@Employee;
 DECLARE @Event BIGINT=SCOPE_IDENTITY();
 INSERT dbo.ThongBaoCapHang(MaSuKien,MaTaiKhoan,NoiDung)
 SELECT DISTINCT @Event,a.MaTaiKhoan,CONCAT(y.SoYeuCau,N': ',@After,N' ',LEFT(@Reason,300))
 FROM dbo.YeuCauCapHang y JOIN dbo.Kho k ON k.MaKho=y.MaKhoDich
 JOIN dbo.TaiKhoan a ON a.DangHoatDong=1 JOIN dbo.NhanVien n ON n.MaNhanVien=a.MaNhanVien AND n.DangHoatDong=1
 JOIN dbo.VaiTro v ON v.MaVaiTro=a.MaVaiTro LEFT JOIN dbo.PhanCongKhoTong pc ON pc.MaTaiKhoan=a.MaTaiKhoan AND pc.DangHoatDong=1
 JOIN dbo.QuyTrinhCapHang w ON w.MaYeuCau=y.MaYeuCau
 WHERE y.MaYeuCau=@Id AND @After<>'Draft' AND (
  (pc.MaKho IS NULL AND v.KyHieuVaiTro IN('StoreManager','Staff') AND n.MaCuaHang=k.MaCuaHang AND (v.KyHieuVaiTro='StoreManager' OR n.MaNhanVien=y.MaNhanVien))
  OR (pc.MaKho IS NOT NULL AND v.KyHieuVaiTro IN('WarehouseManager','WarehouseStaff') AND EXISTS(SELECT 1 FROM dbo.SuKienCapHang e WHERE e.MaYeuCau=@Id AND e.HanhDong='managerApprove') AND @After NOT IN('PendingManagerApproval','Rejected') AND (v.KyHieuVaiTro='WarehouseManager' OR a.MaTaiKhoan=w.MaTaiKhoanKhoXuLy OR (@After='ManagerApproved' AND v.KyHieuVaiTro='WarehouseStaff'))));
END;
GO

CREATE OR ALTER PROCEDURE dbo.usp_ThaoTacCapHangV2
 @MaYeuCau INT,@HanhDong VARCHAR(20),@PhienBan BINARY(8),@Khoa VARCHAR(24),@MaNhanVien INT,
 @DuLieu NVARCHAR(MAX)=N'{}',@LyDo NVARCHAR(1000)=N'',@MaTaiKhoan INT=NULL,@AdminCucBo BIT=0
WITH EXECUTE AS OWNER
AS
BEGIN
 SET NOCOUNT ON;SET XACT_ABORT ON;
 BEGIN TRY
 BEGIN TRANSACTION;
 DECLARE @Role VARCHAR(30),@Kho INT,@Loai VARCHAR(10),@Hash VARBINARY(32)=HASHBYTES('SHA2_256',CONCAT('V2Action|',@MaYeuCau,'|',@HanhDong,'|',CONVERT(VARCHAR(16),@PhienBan,2),'|',@MaTaiKhoan,'|',@MaNhanVien,'|',@DuLieu,'|',@LyDo)),@Replay BIT,@Id INT=@MaYeuCau;
 EXEC dbo.usp_DanhTinhCapHangV2 @MaTaiKhoan,@MaNhanVien,@AdminCucBo,@Role OUTPUT,@Kho OUTPUT,@Loai OUTPUT;
 EXEC dbo.usp_BatDauCapHang @Khoa,@Hash,@Id OUTPUT,@Replay OUTPUT;
 DECLARE @Stage VARCHAR(30),@Next VARCHAR(30),@Dest INT,@Source INT=(SELECT MaKho FROM dbo.Kho WHERE LoaiKho='Central' AND DangHoatDong=1),@Creator INT,@Assigned INT,@Transfer INT,@Version BINARY(8);
 SELECT @Stage=w.TrangThai,@Dest=y.MaKhoDich,@Creator=y.MaNhanVien,@Assigned=w.MaTaiKhoanKhoXuLy,@Transfer=w.MaPhieuChuyen,@Version=w.PhienBan
 FROM dbo.QuyTrinhCapHang w WITH(UPDLOCK,HOLDLOCK) JOIN dbo.YeuCauCapHang y ON y.MaYeuCau=w.MaYeuCau WHERE w.MaYeuCau=@Id;
 IF @Stage IS NULL THROW 55807,'Workflow not found',1;
 DECLARE @Branch BIT=CASE WHEN @Loai='Branch' AND @Kho=@Dest THEN 1 ELSE 0 END,@Central BIT=CASE WHEN @Loai='Central' AND @Kho=@Source THEN 1 ELSE 0 END;
 IF @Role<>'Admin' AND @Branch=0 AND @Central=0 THROW 55803,'Location denied',1;
 IF @Role<>'Admin' AND @Central=1 AND ((@Role='WarehouseStaff' AND NOT(@Assigned=@MaTaiKhoan OR (@Assigned IS NULL AND @Stage='ManagerApproved'))) OR @Stage IN('Draft','PendingManagerApproval','Rejected')) THROW 55803,'Warehouse queue denied',1;
 IF @Replay=1 BEGIN COMMIT;SELECT @Id AS id;RETURN;END;
 IF @Version<>@PhienBan OR @PhienBan IS NULL THROW 55806,'Workflow changed',1;
 IF ISJSON(@DuLieu)<>1 THROW 55804,'Invalid payload',1;
 DECLARE @BM BIT=CASE WHEN @Branch=1 AND @Role='StoreManager' THEN 1 ELSE 0 END,
 @WM BIT=CASE WHEN @Central=1 AND @Role='WarehouseManager' THEN 1 ELSE 0 END,
 @WS BIT=CASE WHEN @Central=1 AND @Role='WarehouseStaff' AND @Assigned=@MaTaiKhoan THEN 1 ELSE 0 END,
 @Receiver BIT=CASE WHEN @Branch=1 AND (@Role='StoreManager' OR (@Role='Staff' AND EXISTS(SELECT 1 FROM dbo.QuyenKho WHERE MaTaiKhoan=@MaTaiKhoan AND MaKho=@Dest AND HanhDong='Receive'))) THEN 1 ELSE 0 END;
 DECLARE @Admin BIT=CASE WHEN @Role='Admin' THEN 1 ELSE 0 END;
 IF @HanhDong IN('managerApprove','managerReject') AND (@Creator=@MaNhanVien OR EXISTS(SELECT 1 FROM dbo.TaiKhoan WHERE MaTaiKhoan=@MaTaiKhoan AND MaNhanVien=@Creator)) THROW 55803,'Cannot approve own request',1;
 IF @HanhDong IN('managerReject','shortage','rejectDispatch','releaseForRecount','discrepancy','proposeResolution','acceptResolution','cancel') AND NULLIF(LTRIM(RTRIM(@LyDo)),N'') IS NULL THROW 55804,'Reason required',1;
 SET @Next=CASE
 WHEN @HanhDong='submit' AND @Stage='Draft' AND (@Admin=1 OR (@Branch=1 AND @Creator=@MaNhanVien)) THEN 'PendingManagerApproval'
 WHEN @HanhDong='managerApprove' AND @Stage='PendingManagerApproval' AND (@Admin=1 OR @BM=1) AND JSON_VALUE(@DuLieu,'$.confirmed')='true' THEN 'ManagerApproved'
 WHEN @HanhDong='managerReject' AND @Stage='PendingManagerApproval' AND (@Admin=1 OR @BM=1) THEN 'Rejected'
 WHEN @HanhDong='claim' AND @Stage='ManagerApproved' AND (@Admin=1 OR (@Central=1 AND @Role='WarehouseStaff' AND @Assigned IS NULL)) THEN 'WarehouseReview'
 WHEN @HanhDong='shortage' AND @Stage='WarehouseReview' AND (@Admin=1 OR @WS=1) THEN 'InsufficientStock'
 WHEN @HanhDong='retry' AND @Stage='InsufficientStock' AND (@Admin=1 OR @WM=1) THEN 'WarehouseReview'
 WHEN @HanhDong='reserve' AND @Stage='WarehouseReview' AND (@Admin=1 OR @WS=1) THEN 'StockReserved'
 WHEN @HanhDong='pack' AND @Stage='StockReserved' AND (@Admin=1 OR @WS=1) AND JSON_VALUE(@DuLieu,'$.packed')='true' THEN 'Prepared'
 WHEN @HanhDong='requestDispatch' AND @Stage='Prepared' AND (@Admin=1 OR @WS=1) THEN 'PendingDispatchApproval'
 WHEN @HanhDong='approveDispatch' AND @Stage='PendingDispatchApproval' AND (@Admin=1 OR @WM=1) THEN 'DispatchApproved'
 WHEN @HanhDong='rejectDispatch' AND @Stage='PendingDispatchApproval' AND (@Admin=1 OR @WM=1) THEN 'DispatchRejected'
 WHEN @HanhDong='releaseForRecount' AND @Stage='DispatchRejected' AND (@Admin=1 OR @WM=1) THEN 'WarehouseReview'
 WHEN @HanhDong='repack' AND @Stage='DispatchRejected' AND (@Admin=1 OR @WM=1) THEN 'StockReserved'
 WHEN @HanhDong='dispatch' AND @Stage='DispatchApproved' AND (@Admin=1 OR @WM=1) THEN 'InTransit'
 WHEN @HanhDong='updateShipping' AND @Stage IN('DispatchApproved','InTransit','PendingBranchReceipt') AND (@Admin=1 OR @WM=1) THEN @Stage
 WHEN @HanhDong='arrive' AND @Stage='InTransit' AND (@Admin=1 OR @Receiver=1) THEN 'PendingBranchReceipt'
 WHEN @HanhDong='receive' AND @Stage='PendingBranchReceipt' AND (@Admin=1 OR @Receiver=1) THEN 'Completed'
 WHEN @HanhDong='discrepancy' AND @Stage='PendingBranchReceipt' AND (@Admin=1 OR @Receiver=1) THEN 'Discrepancy'
 WHEN @HanhDong='proposeResolution' AND @Stage='Discrepancy' AND (@Admin=1 OR @WM=1) THEN 'Discrepancy'
 WHEN @HanhDong='acceptResolution' AND @Stage='Discrepancy' AND (@Admin=1 OR @BM=1) THEN 'PendingBranchReceipt'
 WHEN @HanhDong='cancel' AND @Stage IN('Draft','PendingManagerApproval') AND (@Admin=1 OR (@Branch=1 AND @Creator=@MaNhanVien) OR (@Stage='PendingManagerApproval' AND @BM=1)) THEN 'Cancelled'
 WHEN @HanhDong='cancel' AND @Stage IN('ManagerApproved','WarehouseReview','InsufficientStock','StockReserved','Prepared','PendingDispatchApproval','DispatchRejected','DispatchApproved') AND (@Admin=1 OR @WM=1) THEN 'Cancelled' END;
 IF @Next IS NULL THROW 55806,'Action or state denied',1;
 DECLARE @OldVer BINARY(8),@InnerKey VARCHAR(24)=LEFT(CONVERT(VARCHAR(64),HASHBYTES('SHA2_256',CONCAT(@Khoa,'Engine')),2),24),@EngineAction VARCHAR(20),@Items NVARCHAR(MAX)=JSON_QUERY(@DuLieu,'$.items');
 IF @HanhDong='submit' BEGIN
  SELECT @OldVer=PhienBan FROM dbo.YeuCauCapHang WHERE MaYeuCau=@Id;
  EXEC dbo.usp_ThaoTacYeuCauCapHang @Id,'Submit',@OldVer,@InnerKey,@MaNhanVien,N'',@MaTaiKhoan,@AdminCucBo;
 END;
 IF @HanhDong='managerReject' UPDATE dbo.YeuCauCapHang SET TrangThai='Rejected' WHERE MaYeuCau=@Id AND TrangThai='Submitted';
 IF @HanhDong='claim' BEGIN
  SELECT @Transfer=MaPhieuChuyen FROM dbo.PhieuChuyenKho WHERE MaYeuCau=@Id;
  IF @Transfer IS NULL BEGIN
   SELECT @OldVer=PhienBan FROM dbo.YeuCauCapHang WHERE MaYeuCau=@Id;
   DECLARE @New TABLE(id INT);INSERT @New EXEC dbo.usp_TaoPhieuChuyenKho @Id,@OldVer,@InnerKey,@MaNhanVien,@MaTaiKhoan,@AdminCucBo;SELECT @Transfer=id FROM @New;
  END;
  UPDATE dbo.QuyTrinhCapHang SET MaTaiKhoanKhoXuLy=@MaTaiKhoan,MaPhieuChuyen=@Transfer WHERE MaYeuCau=@Id;
 END;
 IF @HanhDong IN('reserve','pack','shortage') BEGIN
  IF @Items IS NULL THROW 55804,'Counted quantities required',1;
  DECLARE @Count TABLE(productId INT PRIMARY KEY,quantity INT);
  INSERT @Count SELECT productId,quantity FROM OPENJSON(@Items) WITH(productId INT,quantity INT);
  IF (SELECT COUNT(*) FROM @Count) NOT BETWEEN 1 AND 50 OR EXISTS(SELECT 1 FROM @Count WHERE quantity IS NULL OR quantity NOT BETWEEN 0 AND 1000000)
   OR EXISTS(SELECT productId FROM @Count EXCEPT SELECT MaSanPham FROM dbo.ChiTietYeuCauCapHang WHERE MaYeuCau=@Id)
   OR EXISTS(SELECT MaSanPham FROM dbo.ChiTietYeuCauCapHang WHERE MaYeuCau=@Id EXCEPT SELECT productId FROM @Count) THROW 55804,'Counted lines do not match request',1;
  IF @HanhDong<>'shortage' AND EXISTS(SELECT 1 FROM @Count c JOIN dbo.ChiTietYeuCauCapHang d ON d.MaYeuCau=@Id AND d.MaSanPham=c.productId WHERE c.quantity<>d.SoLuong) THROW 55804,'Counted amounts do not match',1;
  INSERT dbo.KiemDemCapHang(MaYeuCau,LoaiKiemDem,MaTaiKhoan,MaNhanVien,AdminCucBo,DaDongGoi,GhiChu)
  VALUES(@Id,CASE WHEN @HanhDong='pack' THEN 'Packing' ELSE 'Availability' END,@MaTaiKhoan,@MaNhanVien,@AdminCucBo,CASE WHEN @HanhDong='pack' THEN 1 ELSE 0 END,@LyDo);
  DECLARE @CountId INT=SCOPE_IDENTITY();
  INSERT dbo.ChiTietKiemDemCapHang(MaKiemDem,MaYeuCau,MaDongYeuCau,MaSanPham,SoLuongDemCoSo)
  SELECT @CountId,@Id,d.MaDongYeuCau,d.MaSanPham,c.quantity FROM @Count c JOIN dbo.ChiTietYeuCauCapHang d ON d.MaYeuCau=@Id AND d.MaSanPham=c.productId;
 END;
 IF @HanhDong='approveDispatch' AND NOT EXISTS(SELECT 1 FROM dbo.KiemDemCapHang WHERE MaYeuCau=@Id AND LoaiKiemDem='Packing' AND DaDongGoi=1) THROW 55804,'Packing record required',1;
 IF @HanhDong='reserve' SET @EngineAction='Approve';
 IF @HanhDong='dispatch' SET @EngineAction='Dispatch';
 IF @HanhDong='receive' SET @EngineAction='Receive';
 IF @HanhDong='discrepancy' SET @EngineAction='Incident';
 IF @EngineAction IS NOT NULL BEGIN
  SELECT @OldVer=PhienBan FROM dbo.PhieuChuyenKho WHERE MaPhieuChuyen=@Transfer;
  IF @HanhDong IN('receive','discrepancy') AND @Items IS NULL THROW 55804,'Actual lot counts required',1;
  EXEC dbo.usp_ThaoTacPhieuChuyenKho @Transfer,@EngineAction,@OldVer,@InnerKey,@MaNhanVien,@Items,@LyDo,N'',@MaTaiKhoan,@AdminCucBo;
 END;
 IF @HanhDong='releaseForRecount' BEGIN
  SET @DuLieu=(SELECT MaLo AS lotId,MaSanPham AS productId,SoLuong AS quantity FROM dbo.PhanBoLoChuyen WHERE MaPhieuChuyen=@Transfer FOR JSON PATH);
  DELETE dbo.PhanBoLoChuyen WHERE MaPhieuChuyen=@Transfer;
  UPDATE dbo.PhieuChuyenKho SET TrangThai='Draft',TongGiaTri=0 WHERE MaPhieuChuyen=@Transfer AND TrangThai='Approved';
  UPDATE dbo.YeuCauCapHang SET TrangThai='Submitted' WHERE MaYeuCau=@Id;
 END;
 IF @HanhDong='cancel' BEGIN
  IF EXISTS(SELECT 1 FROM dbo.PhieuChuyenKho WHERE MaYeuCau=@Id AND TrangThai NOT IN('Draft','Approved')) THROW 55806,'Cannot cancel after dispatch',1;
  UPDATE dbo.PhieuChuyenKho SET TrangThai='Cancelled' WHERE MaYeuCau=@Id;
  UPDATE dbo.YeuCauCapHang SET TrangThai='Cancelled' WHERE MaYeuCau=@Id;
 END;
 IF @HanhDong='proposeResolution' UPDATE dbo.QuyTrinhCapHang SET MaTaiKhoanDeXuatDoiSoat=@MaTaiKhoan,MaTaiKhoanDongYDoiSoat=NULL,NoiDungDoiSoat=@LyDo WHERE MaYeuCau=@Id;
 IF @HanhDong='acceptResolution' BEGIN
  IF NOT EXISTS(SELECT 1 FROM dbo.QuyTrinhCapHang WHERE MaYeuCau=@Id AND NoiDungDoiSoat IS NOT NULL) THROW 55804,'Central resolution required',1;
  IF EXISTS(SELECT 1 FROM dbo.SuKienCapHang WHERE MaSuKien=(SELECT MAX(MaSuKien) FROM dbo.SuKienCapHang WHERE MaYeuCau=@Id AND HanhDong='proposeResolution') AND (MaNhanVien=@MaNhanVien OR MaTaiKhoan=@MaTaiKhoan)) THROW 55803,'Two distinct reviewers required',1;
  UPDATE dbo.QuyTrinhCapHang SET MaTaiKhoanDongYDoiSoat=@MaTaiKhoan WHERE MaYeuCau=@Id;
  UPDATE dbo.SuCoNhanHang SET DaXuLy=1,KetQuaXuLy=@LyDo,BangChungXuLy=N'Đã đối soát hai bên trong quy trình v2',NgayXuLy=SYSUTCDATETIME() WHERE MaPhieuChuyen=@Transfer AND DaXuLy=0;
  UPDATE dbo.PhieuChuyenKho SET TrangThai='Shipping' WHERE MaPhieuChuyen=@Transfer AND TrangThai='Incident';
 END;
 IF @HanhDong='discrepancy' UPDATE dbo.QuyTrinhCapHang SET NoiDungDoiSoat=NULL,MaTaiKhoanDeXuatDoiSoat=NULL,MaTaiKhoanDongYDoiSoat=NULL WHERE MaYeuCau=@Id;
 IF @HanhDong='dispatch' BEGIN
  IF NOT EXISTS(SELECT 1 FROM dbo.VanChuyenCapHang WHERE MaYeuCau=@Id) INSERT dbo.VanChuyenCapHang(MaYeuCau) VALUES(@Id);
  UPDATE dbo.VanChuyenCapHang SET DonViVanChuyen=COALESCE(JSON_VALUE(@DuLieu,'$.carrier'),N''),MaVanDon=COALESCE(JSON_VALUE(@DuLieu,'$.tracking'),N''),BanGiaoLucUTC=SYSUTCDATETIME(),MaNguoiCapNhat=@MaTaiKhoan WHERE MaYeuCau=@Id;
 END;
 IF @HanhDong='updateShipping' BEGIN
  IF NOT EXISTS(SELECT 1 FROM dbo.VanChuyenCapHang WHERE MaYeuCau=@Id) INSERT dbo.VanChuyenCapHang(MaYeuCau) VALUES(@Id);
  UPDATE dbo.VanChuyenCapHang SET DonViVanChuyen=COALESCE(JSON_VALUE(@DuLieu,'$.carrier'),N''),MaVanDon=COALESCE(JSON_VALUE(@DuLieu,'$.tracking'),N''),NgayCapNhat=SYSUTCDATETIME(),MaNguoiCapNhat=@MaTaiKhoan WHERE MaYeuCau=@Id;
 END;
 IF @HanhDong='arrive' UPDATE dbo.VanChuyenCapHang SET DenChiNhanhLucUTC=SYSUTCDATETIME(),NgayCapNhat=SYSUTCDATETIME(),MaNguoiCapNhat=@MaTaiKhoan WHERE MaYeuCau=@Id;
 IF @HanhDong IN('receive','discrepancy') INSERT dbo.KiemDemCapHang(MaYeuCau,LoaiKiemDem,MaTaiKhoan,MaNhanVien,AdminCucBo,GhiChu,DuLieuTheoLo) VALUES(@Id,'Receipt',@MaTaiKhoan,@MaNhanVien,@AdminCucBo,@LyDo,@Items);
 UPDATE dbo.QuyTrinhCapHang SET TrangThai=@Next,NgayCapNhat=SYSUTCDATETIME() WHERE MaYeuCau=@Id;
 EXEC dbo.usp_SuKienCapHangV2 @Id,@HanhDong,@Stage,@Next,@Khoa,@Hash,@MaTaiKhoan,@MaNhanVien,@AdminCucBo,@Role,@LyDo,@DuLieu;
 COMMIT;SELECT @Id AS id;
 END TRY BEGIN CATCH IF @@TRANCOUNT>0 ROLLBACK;THROW;END CATCH
END;
GO

CREATE OR ALTER PROCEDURE dbo.usp_PhanCongDiaDiemV2
 @Target INT,@Warehouse INT,@Account INT=NULL,@Local BIT=0
WITH EXECUTE AS OWNER
AS
BEGIN
 SET NOCOUNT ON;SET XACT_ABORT ON;
 BEGIN TRY
 BEGIN TRANSACTION;
 IF NOT(@Local=1 AND @Account IS NULL) AND NOT EXISTS(SELECT 1 FROM dbo.TaiKhoan a JOIN dbo.VaiTro v ON v.MaVaiTro=a.MaVaiTro JOIN dbo.NhanVien n ON n.MaNhanVien=a.MaNhanVien WHERE a.MaTaiKhoan=@Account AND a.DangHoatDong=1 AND n.DangHoatDong=1 AND v.KyHieuVaiTro='Admin') THROW 55803,'Admin only',1;
 DECLARE @Employee INT,@TargetRole VARCHAR(30),@Type VARCHAR(10),@Store INT;
 SELECT @Employee=n.MaNhanVien,@TargetRole=v.KyHieuVaiTro FROM dbo.TaiKhoan a WITH(UPDLOCK,HOLDLOCK) JOIN dbo.NhanVien n ON n.MaNhanVien=a.MaNhanVien JOIN dbo.VaiTro v ON v.MaVaiTro=a.MaVaiTro WHERE a.MaTaiKhoan=@Target AND a.DangHoatDong=1 AND n.DangHoatDong=1 AND v.KyHieuVaiTro IN('Staff','StoreManager','WarehouseManager','WarehouseStaff');
 SELECT @Type=k.LoaiKho,@Store=k.MaCuaHang FROM dbo.Kho k LEFT JOIN dbo.CuaHang c ON c.MaCuaHang=k.MaCuaHang WHERE k.MaKho=@Warehouse AND k.DangHoatDong=1 AND (k.LoaiKho='Central' OR c.DangHoatDong=1);
 IF @Employee IS NULL OR @Type IS NULL THROW 55804,'Invalid account/location',1;
 IF (@TargetRole IN('WarehouseManager','WarehouseStaff') AND @Type<>'Central') OR (@TargetRole IN('StoreManager','Staff') AND @Type<>'Branch')
  THROW 55804,'Role does not match warehouse type',1;
 IF EXISTS(SELECT 1 FROM dbo.QuyTrinhCapHang WHERE MaTaiKhoanKhoXuLy=@Target AND TrangThai NOT IN('Completed','Rejected','Cancelled')) THROW 55806,'Employee still has active warehouse tasks',1;
 DELETE dbo.QuyenKho WHERE MaTaiKhoan=@Target;
 UPDATE dbo.NhanVien SET MaCuaHang=CASE WHEN @Type='Central' THEN NULL ELSE @Store END WHERE MaNhanVien=@Employee;
 IF @Type='Central' BEGIN
  IF EXISTS(SELECT 1 FROM dbo.PhanCongKhoTong WHERE MaTaiKhoan=@Target) UPDATE dbo.PhanCongKhoTong SET MaKho=@Warehouse,DangHoatDong=1,MaNguoiPhanCong=@Account,AdminCucBo=@Local,NgayCapNhat=SYSUTCDATETIME() WHERE MaTaiKhoan=@Target;
  ELSE INSERT dbo.PhanCongKhoTong(MaTaiKhoan,MaKho,MaNguoiPhanCong,AdminCucBo) VALUES(@Target,@Warehouse,@Account,@Local);
  INSERT dbo.QuyenKho VALUES(@Target,@Warehouse,'Read'),(@Target,@Warehouse,'Purchase'),(@Target,@Warehouse,'Transfer');
 END ELSE BEGIN
  UPDATE dbo.PhanCongKhoTong SET DangHoatDong=0,MaNguoiPhanCong=@Account,AdminCucBo=@Local,NgayCapNhat=SYSUTCDATETIME() WHERE MaTaiKhoan=@Target;
  INSERT dbo.QuyenKho VALUES(@Target,@Warehouse,'Receive');
 END;
 DELETE dbo.PhienDangNhap WHERE MaTaiKhoan=@Target;
 INSERT dbo.NhatKyKho(LoaiDoiTuong,MaDoiTuong,HanhDong,MaTaiKhoan,LoaiTacNhan,DuLieu) VALUES('WorkLocation',@Target,'Assign',@Account,CASE WHEN @Local=1 THEN 'LocalAdmin' ELSE 'Account' END,CONCAT(N'{"warehouseId":',@Warehouse,N'}'));
 COMMIT;
 END TRY BEGIN CATCH IF @@TRANCOUNT>0 ROLLBACK;THROW;END CATCH
END;
GO

CREATE OR ALTER PROCEDURE dbo.usp_KiemKeKho
 @Action VARCHAR(10),@TaiKhoan INT,@NhanVien INT,@Local BIT,@Kho INT=NULL,@Id INT=NULL,@Reason NVARCHAR(300),
 @Items NVARCHAR(MAX)=NULL,@Key VARCHAR(24)=NULL,@Version VARBINARY(8)=NULL
WITH EXECUTE AS OWNER
AS
BEGIN
 SET NOCOUNT ON;SET XACT_ABORT ON;
 BEGIN TRY
  BEGIN TRANSACTION;
  DECLARE @Role VARCHAR(30),@ActorKho INT,@Loai VARCHAR(10),@Lock INT;
  EXEC dbo.usp_DanhTinhCapHangV2 @TaiKhoan,@NhanVien,@Local,@Role OUTPUT,@ActorKho OUTPUT,@Loai OUTPUT;
  EXEC @Lock=sys.sp_getapplock @Resource='CapHang:Workflow',@LockMode='Exclusive',@LockOwner='Transaction',@LockTimeout=5000;
  IF @Lock<0 THROW 55924,'Concurrent stock update',1;
  IF NULLIF(LTRIM(RTRIM(@Reason)),N'') IS NULL THROW 55921,'Reason required',1;
  IF @Action='create'
  BEGIN
   IF @Key IS NULL OR LEN(@Key)<>24 OR ISJSON(@Items)<>1 THROW 55921,'Invalid data',1;
   DECLARE @Hash VARBINARY(32)=HASHBYTES('SHA2_256',CONCAT(@TaiKhoan,':',@NhanVien,':',@Local,':',@Kho,':',@Reason,':',@Items));
   SELECT @Id=MaKiemKe FROM dbo.KiemKeKho WITH(UPDLOCK,HOLDLOCK) WHERE KhoaTao=@Key;
   IF @Id IS NOT NULL BEGIN
    IF NOT EXISTS(SELECT 1 FROM dbo.KiemKeKho WHERE MaKiemKe=@Id AND HashTao=@Hash) THROW 55924,'Replay changed',1;
    COMMIT;SELECT @Id AS id;RETURN;
   END;
   IF NOT EXISTS(SELECT 1 FROM dbo.Kho WHERE MaKho=@Kho AND DangHoatDong=1) OR (@Role<>'Admin' AND @ActorKho<>@Kho) THROW 55922,'Warehouse forbidden',1;
   DECLARE @Lines TABLE(Lo INT,Qty INT,Book INT);
   INSERT @Lines SELECT TRY_CONVERT(INT,JSON_VALUE(value,'$.lotId')),TRY_CONVERT(INT,JSON_VALUE(value,'$.quantity')),TRY_CONVERT(INT,JSON_VALUE(value,'$.bookStock')) FROM OPENJSON(@Items);
   IF NOT EXISTS(SELECT 1 FROM @Lines) OR (SELECT COUNT(*) FROM @Lines)>100 OR EXISTS(SELECT 1 FROM @Lines WHERE Lo IS NULL OR Lo<1 OR Qty IS NULL OR Qty<0 OR Book IS NULL OR Book<0) OR EXISTS(SELECT Lo FROM @Lines GROUP BY Lo HAVING COUNT(*)>1) THROW 55921,'Invalid count lines',1;
   IF EXISTS(SELECT 1 FROM @Lines x LEFT JOIN dbo.TonKhoLo t WITH(UPDLOCK,HOLDLOCK) ON t.MaKho=@Kho AND t.MaLo=x.Lo WHERE t.MaLo IS NULL OR t.SoLuong<>x.Book) THROW 55921,'Count existing lots only',1;
   INSERT dbo.KiemKeKho(MaKho,MaNhanVien,MaTaiKhoan,AdminCucBo,LyDo,KhoaTao,HashTao) VALUES(@Kho,@NhanVien,@TaiKhoan,@Local,@Reason,@Key,@Hash);
   SET @Id=SCOPE_IDENTITY();
   INSERT dbo.ChiTietKiemKeKho SELECT @Id,t.MaLo,l.MaSanPham,t.SoLuong,x.Qty,d.DonViTinhSnapshot FROM @Lines x
    JOIN dbo.TonKhoLo t WITH(UPDLOCK,HOLDLOCK) ON t.MaKho=@Kho AND t.MaLo=x.Lo JOIN dbo.LoHang l ON l.MaLo=t.MaLo
    JOIN dbo.ChiTietPhieuNhap d ON d.MaChiTietPhieuNhap=l.MaChiTietPhieuNhap;
  END
  ELSE IF @Action IN('approve','reject')
  BEGIN
   DECLARE @Creator INT,@CreatorAccount INT,@CreatorLocal BIT,@State VARCHAR(12),@ActualVersion VARBINARY(8);
   SELECT @Kho=MaKho,@Creator=MaNhanVien,@CreatorAccount=MaTaiKhoan,@CreatorLocal=AdminCucBo,@State=TrangThai,@ActualVersion=PhienBan FROM dbo.KiemKeKho WITH(UPDLOCK,HOLDLOCK) WHERE MaKiemKe=@Id;
   IF @State IS NULL THROW 55923,'Not found',1;
   IF @Role NOT IN('Admin','StoreManager','WarehouseManager') OR (@Role<>'Admin' AND (@ActorKho<>@Kho OR (@Role='WarehouseManager' AND @Loai<>'Central') OR (@Role='StoreManager' AND @Loai<>'Branch'))) THROW 55922,'Reviewer forbidden',1;
   IF @Creator=@NhanVien OR @CreatorAccount=@TaiKhoan OR (@CreatorLocal=1 AND @Local=1) THROW 55922,'Cannot self approve',1;
   IF @State<>'Submitted' OR @Version IS NULL OR @Version<>@ActualVersion THROW 55924,'State/version changed',1;
   IF @Action='approve'
   BEGIN
    DECLARE @Product INT,@Resource NVARCHAR(255);
    DECLARE products CURSOR LOCAL FAST_FORWARD FOR SELECT DISTINCT MaSanPham FROM dbo.ChiTietKiemKeKho WHERE MaKiemKe=@Id ORDER BY MaSanPham;
    OPEN products;FETCH NEXT FROM products INTO @Product;
    WHILE @@FETCH_STATUS=0 BEGIN
     SET @Resource=CONCAT('Stock:',@Kho,':',@Product);
     EXEC @Lock=sys.sp_getapplock @Resource=@Resource,@LockMode='Exclusive',@LockOwner='Transaction',@LockTimeout=5000;
     IF @Lock<0 THROW 55924,'Concurrent update',1;
     FETCH NEXT FROM products INTO @Product;
    END;
    CLOSE products;DEALLOCATE products;
    IF EXISTS(SELECT 1 FROM dbo.ChiTietKiemKeKho d JOIN dbo.TonKhoLo t WITH(UPDLOCK,HOLDLOCK) ON t.MaKho=@Kho AND t.MaLo=d.MaLo LEFT JOIN dbo.vw_GiuChoLo g ON g.MaKho=t.MaKho AND g.MaLo=t.MaLo
     WHERE d.MaKiemKe=@Id AND (t.SoLuong<>d.TonLucDem OR d.SoLuongThucTe<COALESCE(g.GiuCho,0))) THROW 55924,'Stock changed or held stock exceeds count; recount',1;
    UPDATE t SET SoLuong=d.SoLuongThucTe,NgayCapNhat=SYSUTCDATETIME() FROM dbo.TonKhoLo t JOIN dbo.ChiTietKiemKeKho d ON d.MaLo=t.MaLo WHERE t.MaKho=@Kho AND d.MaKiemKe=@Id;
    INSERT dbo.LichSuBienDongKho(MaKho,MaCuaHang,MaLo,MaSanPham,MaNhanVien,LoaiBienDong,SoLuongThayDoi,TonSauBienDong,MaKiemKe)
     SELECT @Kho,k.MaCuaHang,d.MaLo,d.MaSanPham,@NhanVien,CASE WHEN d.SoLuongThucTe>d.TonLucDem THEN 'ADJUST_IN' ELSE 'ADJUST_OUT' END,d.SoLuongThucTe-d.TonLucDem,d.SoLuongThucTe,@Id
     FROM dbo.ChiTietKiemKeKho d JOIN dbo.Kho k ON k.MaKho=@Kho WHERE d.MaKiemKe=@Id AND d.SoLuongThucTe<>d.TonLucDem;
   END;
   UPDATE dbo.KiemKeKho SET TrangThai=CASE WHEN @Action='approve' THEN 'Approved' ELSE 'Rejected' END,MaNhanVienDuyet=@NhanVien,MaTaiKhoanDuyet=@TaiKhoan,AdminDuyetCucBo=@Local,LyDoXuLy=@Reason,NgayXuLy=SYSUTCDATETIME() WHERE MaKiemKe=@Id;
  END
  ELSE THROW 55921,'Unknown action',1;
  COMMIT;SELECT @Id AS id;
 END TRY BEGIN CATCH IF @@TRANCOUNT>0 ROLLBACK;THROW;END CATCH;
END;
GO

GRANT SELECT ON dbo.PhieuChuyenKho TO salesbi_runtime;
GRANT EXECUTE ON dbo.usp_KiemTraQuyenNhapKho TO salesbi_runtime;
GRANT EXECUTE ON dbo.usp_XacNhanPhieuNhapV2 TO salesbi_runtime;
GRANT EXECUTE ON dbo.usp_ThaoTacCapHangV2 TO salesbi_runtime;
GRANT EXECUTE ON dbo.usp_LuuYeuCauCapHangV2 TO salesbi_runtime;
GRANT EXECUTE ON dbo.usp_PhanCongDiaDiemV2 TO salesbi_runtime;
GRANT EXECUTE ON dbo.usp_KiemKeKho TO salesbi_runtime;
DENY EXECUTE ON dbo.usp_XacNhanPhieuNhap TO salesbi_runtime;
DENY EXECUTE ON dbo.usp_ThaoTacPhieuChuyenKho TO salesbi_runtime;
GO

GO
COMMIT TRANSACTION;
GO
USE [QuanLyBanHangBI];
GO
PRINT N'Schema hoan chinh da duoc tao. Khong co du lieu giao dich hoac danh muc demo.';
GO