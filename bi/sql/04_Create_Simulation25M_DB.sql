/* ============================================================================
   04_Create_Simulation25M_DB.sql
   Tạo database mô phỏng học thuật tách biệt [SalesBI_Simulation_25M]
   - Sao chép dữ liệu nền thật (5 chi nhánh, 6 kho, 154 sản phẩm, 15 nhân viên, 22 KH gốc)
     từ [QuanLyBanHangBI] (KHÔNG sửa [QuanLyBanHangBI]).
   - Mở rộng bảng DonHangBan & ChiTietDonHangBan thêm các cột BI:
     KenhBan, PhuongThucThanhToan, TienHangTruocGiam, GiamGiaToanDon, ThueVAT, GiaVon,
     và cho phép TrangThai = 'Returned' (1%).
   ============================================================================ */

SET NOCOUNT ON;
GO

IF DB_ID(N'SalesBI_Simulation_25M') IS NULL
BEGIN
    CREATE DATABASE [SalesBI_Simulation_25M];
END;
GO

USE [SalesBI_Simulation_25M];
GO

-- Clean rebuild of simulation tables only inside SalesBI_Simulation_25M
IF OBJECT_ID(N'dbo.vw_TonKhoTheoKho', N'V') IS NOT NULL DROP VIEW dbo.vw_TonKhoTheoKho;
IF OBJECT_ID(N'dbo.LichSuBienDongKho', N'U') IS NOT NULL DROP TABLE dbo.LichSuBienDongKho;
IF OBJECT_ID(N'dbo.PhanBoLoChuyen', N'U') IS NOT NULL DROP TABLE dbo.PhanBoLoChuyen;
IF OBJECT_ID(N'dbo.PhieuChuyenKho', N'U') IS NOT NULL DROP TABLE dbo.PhieuChuyenKho;
IF OBJECT_ID(N'dbo.TonKhoLo', N'U') IS NOT NULL DROP TABLE dbo.TonKhoLo;
IF OBJECT_ID(N'dbo.LoHang', N'U') IS NOT NULL DROP TABLE dbo.LoHang;
IF OBJECT_ID(N'dbo.ChiTietPhieuNhap', N'U') IS NOT NULL DROP TABLE dbo.ChiTietPhieuNhap;
IF OBJECT_ID(N'dbo.PhieuNhapHang', N'U') IS NOT NULL DROP TABLE dbo.PhieuNhapHang;
IF OBJECT_ID(N'dbo.ChiTietDonHangBan', N'U') IS NOT NULL DROP TABLE dbo.ChiTietDonHangBan;
IF OBJECT_ID(N'dbo.DonHangBan', N'U') IS NOT NULL DROP TABLE dbo.DonHangBan;
IF OBJECT_ID(N'dbo.PhanCongKhoTong', N'U') IS NOT NULL DROP TABLE dbo.PhanCongKhoTong;
IF OBJECT_ID(N'dbo.TaiKhoan', N'U') IS NOT NULL DROP TABLE dbo.TaiKhoan;
IF OBJECT_ID(N'dbo.NhanVien', N'U') IS NOT NULL DROP TABLE dbo.NhanVien;
IF OBJECT_ID(N'dbo.VaiTro', N'U') IS NOT NULL DROP TABLE dbo.VaiTro;
IF OBJECT_ID(N'dbo.KhachHang', N'U') IS NOT NULL DROP TABLE dbo.KhachHang;
IF OBJECT_ID(N'dbo.Kho', N'U') IS NOT NULL DROP TABLE dbo.Kho;
IF OBJECT_ID(N'dbo.CuaHang', N'U') IS NOT NULL DROP TABLE dbo.CuaHang;
IF OBJECT_ID(N'dbo.SanPham', N'U') IS NOT NULL DROP TABLE dbo.SanPham;
IF OBJECT_ID(N'dbo.NhomSanPham', N'U') IS NOT NULL DROP TABLE dbo.NhomSanPham;
GO

CREATE TABLE dbo.NhomSanPham (
    MaNhomSanPham  INT           NOT NULL CONSTRAINT PK_Sim_NhomSanPham PRIMARY KEY,
    TenNhomSanPham NVARCHAR(100) NOT NULL,
    NhomChinh      NVARCHAR(100) NOT NULL
);

CREATE TABLE dbo.SanPham (
    MaSanPham        INT            NOT NULL CONSTRAINT PK_Sim_SanPham PRIMARY KEY,
    MaHangHoa        VARCHAR(40)    NOT NULL CONSTRAINT UQ_Sim_SanPham_SKU UNIQUE,
    TenSanPham       NVARCHAR(200)  NOT NULL,
    MaNhomSanPham    INT            NOT NULL CONSTRAINT FK_Sim_SanPham_Nhom REFERENCES dbo.NhomSanPham(MaNhomSanPham),
    DonViTinh        NVARCHAR(30)   NULL,
    GiaBan           DECIMAL(18,2)  NULL,
    NguongNhapLai    INT            NOT NULL,
    DangHoatDong     BIT            NOT NULL,
    ThuongHieu       NVARCHAR(100)  NULL,
    DungTich         NVARCHAR(100)  NULL,
    QuyCach          NVARCHAR(150)  NULL
);

CREATE TABLE dbo.CuaHang (
    MaCuaHang     INT           NOT NULL CONSTRAINT PK_Sim_CuaHang PRIMARY KEY,
    KyHieuCuaHang VARCHAR(20)   NOT NULL,
    TenCuaHang    NVARCHAR(150) NOT NULL,
    DiaChi        NVARCHAR(255) NULL,
    DangHoatDong  BIT           NOT NULL
);

CREATE TABLE dbo.Kho (
    MaKho        INT           NOT NULL CONSTRAINT PK_Sim_Kho PRIMARY KEY,
    KyHieuKho    VARCHAR(20)   NOT NULL,
    TenKho       NVARCHAR(150) NOT NULL,
    LoaiKho      VARCHAR(10)   NOT NULL,
    MaCuaHang    INT           NULL CONSTRAINT FK_Sim_Kho_CuaHang REFERENCES dbo.CuaHang(MaCuaHang),
    DiaChi       NVARCHAR(255) NULL,
    DangHoatDong BIT           NOT NULL
);

CREATE TABLE dbo.VaiTro (
    MaVaiTro     INT           NOT NULL CONSTRAINT PK_Sim_VaiTro PRIMARY KEY,
    KyHieuVaiTro VARCHAR(30)   NOT NULL,
    TenVaiTro    NVARCHAR(100) NOT NULL
);

CREATE TABLE dbo.NhanVien (
    MaNhanVien     INT           NOT NULL CONSTRAINT PK_Sim_NhanVien PRIMARY KEY,
    KyHieuNhanVien VARCHAR(20)   NOT NULL,
    HoTen          NVARCHAR(120) NOT NULL,
    MaCuaHang      INT           NULL CONSTRAINT FK_Sim_NhanVien_CuaHang REFERENCES dbo.CuaHang(MaCuaHang),
    DangHoatDong   BIT           NOT NULL
);

CREATE TABLE dbo.TaiKhoan (
    MaTaiKhoan   INT NOT NULL CONSTRAINT PK_Sim_TaiKhoan PRIMARY KEY,
    MaNhanVien   INT NOT NULL CONSTRAINT FK_Sim_TaiKhoan_NV REFERENCES dbo.NhanVien(MaNhanVien),
    MaVaiTro     INT NOT NULL CONSTRAINT FK_Sim_TaiKhoan_VT REFERENCES dbo.VaiTro(MaVaiTro),
    DangHoatDong BIT NOT NULL
);

CREATE TABLE dbo.PhanCongKhoTong (
    MaTaiKhoan   INT NOT NULL CONSTRAINT PK_Sim_PhanCong PRIMARY KEY REFERENCES dbo.TaiKhoan(MaTaiKhoan),
    MaKho        INT NOT NULL CONSTRAINT FK_Sim_PhanCong_Kho REFERENCES dbo.Kho(MaKho),
    DangHoatDong BIT NOT NULL
);

CREATE TABLE dbo.KhachHang (
    MaKhachHang     INT           NOT NULL CONSTRAINT PK_Sim_KhachHang PRIMARY KEY,
    KyHieuKhachHang VARCHAR(30)   NOT NULL CONSTRAINT UQ_Sim_KH_Code UNIQUE,
    HoTen           NVARCHAR(120) NOT NULL,
    SoDienThoai     VARCHAR(40)   NULL,
    ThuDienTu       VARCHAR(120)  NULL,
    DiaChi          NVARCHAR(255) NULL,
    NgayTao         DATETIME2(0)  NOT NULL
);

CREATE TABLE dbo.DonHangBan (
    MaDonHangBan        INT           NOT NULL CONSTRAINT PK_Sim_DonHangBan PRIMARY KEY,
    SoDonHang           VARCHAR(30)   NOT NULL CONSTRAINT UQ_Sim_SoDonHang UNIQUE,
    MaKhachHang         INT           NULL     CONSTRAINT FK_Sim_DHB_KH REFERENCES dbo.KhachHang(MaKhachHang),
    MaCuaHang           INT           NOT NULL CONSTRAINT FK_Sim_DHB_CH REFERENCES dbo.CuaHang(MaCuaHang),
    MaNhanVien          INT           NOT NULL CONSTRAINT FK_Sim_DHB_NV REFERENCES dbo.NhanVien(MaNhanVien),
    KenhBan             NVARCHAR(30)  NOT NULL, -- Tại cửa hàng / Giao hàng/App
    PhuongThucThanhToan NVARCHAR(30)  NOT NULL, -- Tiền mặt / Chuyển khoản QR / Thẻ/Ví điện tử
    TrangThai           VARCHAR(15)   NOT NULL CONSTRAINT CK_Sim_DHB_Status CHECK (TrangThai IN ('Draft','Processing','Completed','Cancelled','Returned')),
    TienHangTruocGiam   DECIMAL(18,2) NOT NULL,
    GiamGiaToanDon      DECIMAL(18,2) NOT NULL CONSTRAINT CK_Sim_DHB_Disc CHECK (GiamGiaToanDon >= 0),
    ThueVAT             DECIMAL(18,2) NOT NULL CONSTRAINT DF_Sim_DHB_VAT DEFAULT 0,
    TongTien            DECIMAL(18,2) NOT NULL CONSTRAINT CK_Sim_DHB_Total CHECK (TongTien >= 0),
    NgayTao             DATETIME2(0)  NOT NULL,
    NgayHoanTat         DATETIME2(0)  NULL
);
CREATE INDEX IX_Sim_DHB_StatusDate ON dbo.DonHangBan(TrangThai, NgayHoanTat);
CREATE INDEX IX_Sim_DHB_Branch ON dbo.DonHangBan(MaCuaHang);

CREATE TABLE dbo.ChiTietDonHangBan (
    MaChiTietDonHangBan INT           NOT NULL CONSTRAINT PK_Sim_CTDHB PRIMARY KEY,
    MaDonHangBan        INT           NOT NULL CONSTRAINT FK_Sim_CTDHB_DHB REFERENCES dbo.DonHangBan(MaDonHangBan),
    MaSanPham           INT           NOT NULL CONSTRAINT FK_Sim_CTDHB_SP REFERENCES dbo.SanPham(MaSanPham),
    SoLuong             INT           NOT NULL CONSTRAINT CK_Sim_CTDHB_Qty CHECK (SoLuong > 0),
    DonGiaBan           DECIMAL(18,2) NOT NULL CONSTRAINT CK_Sim_CTDHB_Price CHECK (DonGiaBan >= 0),
    GiaVon              DECIMAL(18,2) NOT NULL CONSTRAINT CK_Sim_CTDHB_Cost CHECK (GiaVon >= 0),
    TienGiamGia         DECIMAL(18,2) NOT NULL,
    ThanhTien           AS CONVERT(DECIMAL(18,2), SoLuong * DonGiaBan - TienGiamGia) PERSISTED,
    CONSTRAINT CK_Sim_CTDHB_Disc CHECK (TienGiamGia >= 0 AND TienGiamGia <= SoLuong * DonGiaBan)
);
CREATE INDEX IX_Sim_CTDHB_Order ON dbo.ChiTietDonHangBan(MaDonHangBan);
CREATE INDEX IX_Sim_CTDHB_Product ON dbo.ChiTietDonHangBan(MaSanPham);

-- Empty compatible warehouse/transfer tables so etl.usp_RunFullETL works seamlessly
CREATE TABLE dbo.PhieuNhapHang (
    MaPhieuNhap  INT NOT NULL PRIMARY KEY,
    SoPhieuNhap  VARCHAR(30) NOT NULL,
    MaCuaHang    INT NULL,
    MaKho        INT NOT NULL REFERENCES dbo.Kho(MaKho),
    MaNhanVien   INT NOT NULL REFERENCES dbo.NhanVien(MaNhanVien),
    TrangThai    VARCHAR(15) NOT NULL,
    TongTien     DECIMAL(18,2) NOT NULL,
    NgayTao      DATETIME2(0) NOT NULL,
    NgayXacNhan  DATETIME2(0) NULL
);

CREATE TABLE dbo.ChiTietPhieuNhap (
    MaChiTietPhieuNhap INT NOT NULL PRIMARY KEY,
    MaPhieuNhap        INT NOT NULL REFERENCES dbo.PhieuNhapHang(MaPhieuNhap),
    MaSanPham          INT NOT NULL REFERENCES dbo.SanPham(MaSanPham),
    SoLuong            INT NOT NULL,
    DonGiaNhap         DECIMAL(18,2) NOT NULL,
    ThanhTien          DECIMAL(18,2) NOT NULL,
    DonViTinhSnapshot  NVARCHAR(30) NULL,
    HanSuDung          DATE NULL
);

CREATE TABLE dbo.LoHang (
    MaLo               INT NOT NULL PRIMARY KEY,
    MaSanPham          INT NOT NULL REFERENCES dbo.SanPham(MaSanPham),
    MaChiTietPhieuNhap INT NOT NULL REFERENCES dbo.ChiTietPhieuNhap(MaChiTietPhieuNhap),
    MaLoQuanLy         VARCHAR(40) NOT NULL
);

CREATE TABLE dbo.TonKhoLo (
    MaKho   INT NOT NULL REFERENCES dbo.Kho(MaKho),
    MaLo    INT NOT NULL REFERENCES dbo.LoHang(MaLo),
    SoLuong INT NOT NULL,
    PRIMARY KEY (MaKho, MaLo)
);

CREATE TABLE dbo.PhieuChuyenKho (
    MaPhieuChuyen  INT NOT NULL PRIMARY KEY,
    SoPhieuChuyen  VARCHAR(30) NOT NULL,
    MaKhoNguon     INT NOT NULL REFERENCES dbo.Kho(MaKho),
    MaKhoDich      INT NOT NULL REFERENCES dbo.Kho(MaKho),
    MaNhanVien     INT NOT NULL REFERENCES dbo.NhanVien(MaNhanVien),
    MaNhanVienNhan INT NULL REFERENCES dbo.NhanVien(MaNhanVien),
    TrangThai      VARCHAR(15) NOT NULL,
    NgayTao        DATETIME2(0) NOT NULL,
    NgayNhan       DATETIME2(0) NULL,
    TongGiaTri     DECIMAL(18,2) NOT NULL DEFAULT 0
);

CREATE TABLE dbo.PhanBoLoChuyen (
    MaPhieuChuyen INT NOT NULL REFERENCES dbo.PhieuChuyenKho(MaPhieuChuyen),
    MaLo          INT NOT NULL REFERENCES dbo.LoHang(MaLo),
    MaSanPham     INT NOT NULL REFERENCES dbo.SanPham(MaSanPham),
    SoLuong       INT NOT NULL,
    PRIMARY KEY (MaPhieuChuyen, MaLo)
);

CREATE TABLE dbo.LichSuBienDongKho (
    MaBienDongKho   BIGINT NOT NULL PRIMARY KEY,
    MaKho           INT NOT NULL REFERENCES dbo.Kho(MaKho),
    MaCuaHang       INT NULL REFERENCES dbo.CuaHang(MaCuaHang),
    MaSanPham       INT NOT NULL REFERENCES dbo.SanPham(MaSanPham),
    MaNhanVien      INT NULL REFERENCES dbo.NhanVien(MaNhanVien),
    LoaiBienDong    VARCHAR(20) NOT NULL,
    SoLuongThayDoi  INT NOT NULL,
    TonSauBienDong  INT NOT NULL,
    MaPhieuNhap     INT NULL,
    MaPhieuChuyen   INT NULL,
    MaDonHangBan    INT NULL,
    MaKiemKe        INT NULL,
    ThoiDiemPhatSinh DATETIME2(0) NOT NULL
);
GO

CREATE VIEW dbo.vw_TonKhoTheoKho AS
SELECT
    k.MaKho, k.KyHieuKho, k.TenKho, k.LoaiKho, k.MaCuaHang,
    p.MaSanPham, p.MaHangHoa, p.TenSanPham, p.MaNhomSanPham, p.DonViTinh,
    CONVERT(BIGINT, COALESCE(SUM(t.SoLuong), 0)) AS TonGhiSo,
    CONVERT(BIGINT, 0) AS GiuCho,
    CONVERT(BIGINT, 0) AS DangGiao,
    CONVERT(BIGINT, COALESCE(SUM(t.SoLuong), 0)) AS KhaDung,
    CONVERT(BIGINT, COALESCE(SUM(t.SoLuong), 0)) AS CoTheXuat,
    p.NguongNhapLai AS NguongThap,
    CONVERT(INT, p.NguongNhapLai * 4) AS NguongCao,
    CONVERT(BIT, 1) AS DaCauHinh
FROM dbo.Kho k
CROSS JOIN dbo.SanPham p
LEFT JOIN dbo.LoHang l ON l.MaSanPham = p.MaSanPham
LEFT JOIN dbo.TonKhoLo t ON t.MaKho = k.MaKho AND t.MaLo = l.MaLo
WHERE k.DangHoatDong = 1 AND p.DangHoatDong = 1
GROUP BY k.MaKho, k.KyHieuKho, k.TenKho, k.LoaiKho, k.MaCuaHang,
         p.MaSanPham, p.MaHangHoa, p.TenSanPham, p.MaNhomSanPham, p.DonViTinh, p.NguongNhapLai;
GO

-- Copy exact master data from QuanLyBanHangBI (read-only)
INSERT dbo.NhomSanPham SELECT MaNhomSanPham, TenNhomSanPham, NhomChinh FROM QuanLyBanHangBI.dbo.NhomSanPham;
INSERT dbo.SanPham SELECT MaSanPham, MaHangHoa, TenSanPham, MaNhomSanPham, DonViTinh, GiaBan, NguongNhapLai, DangHoatDong, ThuongHieu, DungTich, QuyCach FROM QuanLyBanHangBI.dbo.SanPham;
INSERT dbo.CuaHang SELECT MaCuaHang, KyHieuCuaHang, TenCuaHang, DiaChi, DangHoatDong FROM QuanLyBanHangBI.dbo.CuaHang;
INSERT dbo.Kho SELECT MaKho, KyHieuKho, TenKho, LoaiKho, MaCuaHang, DiaChi, DangHoatDong FROM QuanLyBanHangBI.dbo.Kho;
INSERT dbo.VaiTro SELECT MaVaiTro, KyHieuVaiTro, TenVaiTro FROM QuanLyBanHangBI.dbo.VaiTro;
INSERT dbo.NhanVien SELECT MaNhanVien, KyHieuNhanVien, HoTen, MaCuaHang, DangHoatDong FROM QuanLyBanHangBI.dbo.NhanVien;
INSERT dbo.TaiKhoan SELECT MaTaiKhoan, MaNhanVien, MaVaiTro, DangHoatDong FROM QuanLyBanHangBI.dbo.TaiKhoan;
INSERT dbo.PhanCongKhoTong SELECT MaTaiKhoan, MaKho, DangHoatDong FROM QuanLyBanHangBI.dbo.PhanCongKhoTong;
INSERT dbo.KhachHang SELECT MaKhachHang, KyHieuKhachHang, HoTen, SoDienThoai, ThuDienTu, DiaChi, NgayTao FROM QuanLyBanHangBI.dbo.KhachHang;
GO
