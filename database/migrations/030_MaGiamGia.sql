-- Apply once after 029, in the OLTP database.
SET XACT_ABORT ON;
BEGIN TRANSACTION;
IF DB_NAME() <> 'QuanLyBanHangBI' AND DB_NAME() NOT LIKE 'SalesBI[_]WarehouseTest[_][0-9]%'
 THROW 53000, N'Sai database OLTP', 1;

CREATE TABLE dbo.MaGiamGia (
 Id INT IDENTITY PRIMARY KEY,
 Ma VARCHAR(32) NOT NULL UNIQUE CHECK (LEN(Ma)>0 AND Ma COLLATE Latin1_General_100_BIN2 NOT LIKE '%[^A-Z0-9_-]%'),
 Ten NVARCHAR(150) NOT NULL CHECK (LEN(Ten)>0),
 MoTa NVARCHAR(500) NULL,
 Loai VARCHAR(8) NOT NULL CHECK (Loai IN ('percent','fixed')),
 GiaTri DECIMAL(18,2) NOT NULL,
 MucTran DECIMAL(18,2) NULL CHECK (MucTran>0),
 ToiThieu DECIMAL(18,2) NOT NULL CHECK (ToiThieu>=0),
 BatDau DATETIME2(3) NOT NULL, KetThuc DATETIME2(3) NOT NULL,
 GioiHan INT NOT NULL CHECK (GioiHan>0),
 MoiKhach INT NULL CHECK (MoiKhach>0),
 HoatDong BIT NOT NULL,
 NgayTao DATETIME2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
 CapNhat DATETIME2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
 PhienBan ROWVERSION,
 CHECK (GiaTri>0 AND (Loai='fixed' OR GiaTri<=100)),
 CHECK (KetThuc>BatDau)
);
ALTER TABLE dbo.DonHangBan ADD IdMaGiam INT NULL REFERENCES dbo.MaGiamGia(Id),
 MaApDung VARCHAR(32) NULL, TruocMa DECIMAL(18,2) NULL, GiamTheoMa DECIMAL(18,2) NULL;
ALTER TABLE dbo.ChiTietDonHangBan ADD GiamTheoMa DECIMAL(18,2) NULL;
EXEC(N'ALTER TABLE dbo.ChiTietDonHangBan ADD CONSTRAINT CK_ChiTietBan_GiamTheoMa
 CHECK (GiamTheoMa IS NULL OR GiamTheoMa BETWEEN 0 AND TienGiamGia)');
EXEC(N'ALTER TABLE dbo.DonHangBan ADD CONSTRAINT CK_DonBan_MaGiam
 CHECK ((IdMaGiam IS NULL AND MaApDung IS NULL AND TruocMa IS NULL AND GiamTheoMa IS NULL)
 OR (IdMaGiam IS NOT NULL AND MaApDung IS NOT NULL AND TruocMa IS NOT NULL AND GiamTheoMa IS NOT NULL
 AND GiamTheoMa>0 AND TruocMa-GiamTheoMa=TongTien))');
CREATE TABLE dbo.LuotDungMa (
 MaDonHangBan INT PRIMARY KEY REFERENCES dbo.DonHangBan(MaDonHangBan),
 IdMaGiam INT NOT NULL REFERENCES dbo.MaGiamGia(Id),
 MaKhachHang INT NULL REFERENCES dbo.KhachHang(MaKhachHang),
 NgayDung DATETIME2(3) NOT NULL DEFAULT SYSUTCDATETIME()
);
CREATE INDEX IX_LuotDungMa_Khach ON dbo.LuotDungMa(IdMaGiam,MaKhachHang);
EXEC(N'CREATE VIEW dbo.vw_HieuQuaMaGiam AS
 SELECT l.IdMaGiam,d.MaApDung,d.MaDonHangBan,d.SoDonHang,l.MaKhachHang,d.MaCuaHang,
 d.NgayHoanTat,d.TruocMa,d.GiamTheoMa,d.TongTien
 FROM dbo.LuotDungMa l JOIN dbo.DonHangBan d ON d.MaDonHangBan=l.MaDonHangBan
 WHERE d.TrangThai=''Completed''');
DECLARE @principal sysname;
DECLARE principals CURSOR LOCAL FAST_FORWARD FOR SELECT name FROM sys.database_principals WHERE name IN ('salesbi_app','salesbi_runtime');
OPEN principals;
FETCH NEXT FROM principals INTO @principal;
WHILE @@FETCH_STATUS=0
BEGIN
 DECLARE @q NVARCHAR(258)=QUOTENAME(@principal);
 EXEC(N'GRANT SELECT,INSERT,UPDATE ON dbo.MaGiamGia TO '+@q+
 N'; GRANT SELECT,INSERT ON dbo.LuotDungMa TO '+@q+
 N'; GRANT SELECT ON dbo.vw_HieuQuaMaGiam TO '+@q);
 FETCH NEXT FROM principals INTO @principal;
END;
CLOSE principals;
DEALLOCATE principals;
COMMIT;
