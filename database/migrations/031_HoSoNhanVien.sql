-- Run with sqlcmd -b. Optional demo data is a separate, explicit step.
SET XACT_ABORT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
IF DB_NAME() <> N'QuanLyBanHangBI' THROW 56100,'Wrong database',1;
BEGIN TRAN;
IF COL_LENGTH('dbo.NhanVien','NgaySinh') IS NULL
 ALTER TABLE dbo.NhanVien ADD NgaySinh date NULL, NgayVaoLam date NULL, CCCD varchar(12) NULL,
 HoSoMoPhong bit NOT NULL CONSTRAINT DF_NhanVien_Demo DEFAULT(0), PhienBanHoSo rowversion;
GO
IF @@TRANCOUNT=0 THROW 56101,'Missing transaction',1;
IF NOT EXISTS(SELECT 1 FROM sys.indexes WHERE object_id=OBJECT_ID('dbo.NhanVien') AND name='UX_NhanVien_CCCD')
 CREATE UNIQUE INDEX UX_NhanVien_CCCD ON dbo.NhanVien(CCCD) WHERE CCCD IS NOT NULL;
IF OBJECT_ID('dbo.CK_NhanVien_Profile','C') IS NULL
 ALTER TABLE dbo.NhanVien ADD CONSTRAINT CK_NhanVien_Profile CHECK (
 (CCCD IS NULL OR (DATALENGTH(CCCD)=12 AND CCCD NOT LIKE '%[^0-9]%')) AND
 (NgaySinh IS NULL OR NgayVaoLam IS NULL OR NgaySinh<NgayVaoLam));
GRANT UPDATE (HoTen,SoDienThoai,NgaySinh,NgayVaoLam,CCCD,HoSoMoPhong,DangHoatDong) ON dbo.NhanVien TO salesbi_app;
COMMIT;
GO
