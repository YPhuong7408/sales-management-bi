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

GRANT SELECT ON dbo.PhieuChuyenKho TO salesbi_app;
GRANT EXECUTE ON dbo.usp_KiemTraQuyenNhapKho TO salesbi_app;
GRANT EXECUTE ON dbo.usp_XacNhanPhieuNhapV2 TO salesbi_app;
GRANT EXECUTE ON dbo.usp_ThaoTacCapHangV2 TO salesbi_app;
GRANT EXECUTE ON dbo.usp_LuuYeuCauCapHangV2 TO salesbi_app;
GRANT EXECUTE ON dbo.usp_PhanCongDiaDiemV2 TO salesbi_app;
GRANT EXECUTE ON dbo.usp_KiemKeKho TO salesbi_app;
DENY EXECUTE ON dbo.usp_XacNhanPhieuNhap TO salesbi_app;
DENY EXECUTE ON dbo.usp_ThaoTacPhieuChuyenKho TO salesbi_app;
GO
