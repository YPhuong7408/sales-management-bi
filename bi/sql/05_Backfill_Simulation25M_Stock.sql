-- Academic simulation only. Run after a verified backup, never against OLTP/DW.
-- Reconstruct receipts before sales on days 1, 8, 15 and 22 (Vietnam time).
SET NOCOUNT ON;
SET XACT_ABORT ON;
IF DB_NAME() <> N'SalesBI_Simulation_25M' THROW 53100,'Wrong database',1;
SET TRANSACTION ISOLATION LEVEL SERIALIZABLE;
BEGIN TRANSACTION;
DECLARE @lock int;
EXEC @lock=sys.sp_getapplock @Resource='Simulation25M_Stock',@LockMode='Exclusive',@LockOwner='Transaction',@LockTimeout=5000;
IF @lock<0 THROW 53101,'Concurrent run',1;
IF EXISTS(SELECT 1 FROM dbo.PhieuNhapHang) OR EXISTS(SELECT 1 FROM dbo.ChiTietPhieuNhap)
 OR EXISTS(SELECT 1 FROM dbo.LoHang) OR EXISTS(SELECT 1 FROM dbo.TonKhoLo)
 OR EXISTS(SELECT 1 FROM dbo.PhieuChuyenKho) OR EXISTS(SELECT 1 FROM dbo.PhanBoLoChuyen)
 OR EXISTS(SELECT 1 FROM dbo.LichSuBienDongKho) THROW 53102,'Stock already populated',1;
IF (SELECT COUNT(*) FROM dbo.DonHangBan WHERE TrangThai='Completed')<>109591
 OR (SELECT SUM(TongTien) FROM dbo.DonHangBan WHERE TrangThai='Completed')<>40727679062
 OR NOT EXISTS(SELECT 1 FROM dbo.Kho WHERE MaKho=1 AND LoaiKho='Central')
 OR NOT EXISTS(SELECT 1 FROM dbo.TaiKhoan WHERE MaNhanVien=14 AND MaVaiTro=5)
 THROW 53103,'Unexpected source snapshot',1;

SELECT d.MaChiTietDonHangBan lineId,h.MaDonHangBan saleId,k.MaKho wh,h.MaCuaHang store,
 h.MaNhanVien seller,d.MaSanPham product,d.SoLuong qty,d.GiaVon cost,h.NgayHoanTat sold,
 DATEFROMPARTS(YEAR(v.localTime),MONTH(v.localTime),CASE WHEN DAY(v.localTime)>=22 THEN 22
 WHEN DAY(v.localTime)>=15 THEN 15 WHEN DAY(v.localTime)>=8 THEN 8 ELSE 1 END) slot
INTO #sold FROM dbo.DonHangBan h JOIN dbo.ChiTietDonHangBan d ON h.MaDonHangBan=d.MaDonHangBan
JOIN dbo.Kho k ON k.MaCuaHang=h.MaCuaHang AND k.LoaiKho='Branch'
CROSS APPLY(SELECT DATEADD(hour,7,h.NgayHoanTat) localTime)v
WHERE h.TrangThai='Completed' OPTION(MAXDOP 1,MAX_GRANT_PERCENT=0.1);
DECLARE @salesLines int;
SELECT @salesLines=COUNT(*) FROM dbo.ChiTietDonHangBan d JOIN dbo.DonHangBan h
 ON h.MaDonHangBan=d.MaDonHangBan WHERE h.TrangThai='Completed' OPTION(MAXDOP 1,MAX_GRANT_PERCENT=0.1);
IF (SELECT COUNT(*) FROM #sold)<>@salesLines
 OR EXISTS(SELECT product FROM #sold GROUP BY product HAVING MIN(cost)<>MAX(cost))
 THROW 53104,'Branch or unit cost mismatch',1;

DECLARE @last date=(SELECT MAX(slot) FROM #sold);
-- Add closing stock only in the final cycle. Branch target: trailing 30-day demand.
-- Central reserve: 7 days of network demand. No sales = no assumed branch reserve.
SELECT slot,wh,store,product,MAX(cost) cost,SUM(qty) qty,SUM(reserve) reserve
INTO #need FROM (
 SELECT slot,wh,store,product,cost,qty,0 reserve FROM #sold
 UNION ALL SELECT @last,wh,store,product,cost,qty,qty FROM #sold WHERE sold>='20261121 17:00:00'
) n GROUP BY slot,wh,store,product OPTION(MAXDOP 1,MAX_GRANT_PERCENT=0.1);

SELECT CONVERT(int,ROW_NUMBER() OVER(ORDER BY slot,product)) lot,
 CONVERT(int,DENSE_RANK() OVER(ORDER BY slot)) receipt,slot,product,MAX(cost) cost,
 SUM(qty)+(SUM(reserve)*7+29)/30 qty,(SUM(reserve)*7+29)/30 reserve
INTO #lots FROM #need GROUP BY slot,product OPTION(MAXDOP 1,MAX_GRANT_PERCENT=0.1);
SELECT CONVERT(int,DENSE_RANK() OVER(ORDER BY n.slot,n.wh)) transferId,n.*,l.lot
INTO #send FROM #need n JOIN #lots l ON l.slot=n.slot AND l.product=n.product
OPTION(MAXDOP 1,MAX_GRANT_PERCENT=0.1);

INSERT dbo.PhieuNhapHang(MaPhieuNhap,SoPhieuNhap,MaCuaHang,MaKho,MaNhanVien,TrangThai,TongTien,NgayTao,NgayXacNhan)
SELECT receipt,CONCAT('SIM-N-',CONVERT(char(8),slot,112)),NULL,1,14,'Confirmed',SUM(cost*qty),
 DATEADD(hour,-6,CAST(slot AS datetime2)),DATEADD(hour,-5,CAST(slot AS datetime2))
FROM #lots GROUP BY receipt,slot OPTION(MAXDOP 1,MAX_GRANT_PERCENT=0.1);
INSERT dbo.ChiTietPhieuNhap(MaChiTietPhieuNhap,MaPhieuNhap,MaSanPham,SoLuong,DonGiaNhap,ThanhTien,DonViTinhSnapshot,HanSuDung)
SELECT l.lot,l.receipt,l.product,l.qty,l.cost,l.cost*l.qty,p.DonViTinh,DATEADD(day,90,l.slot)
FROM #lots l JOIN dbo.SanPham p ON p.MaSanPham=l.product OPTION(MAXDOP 1,MAX_GRANT_PERCENT=0.1);
INSERT dbo.LoHang(MaLo,MaSanPham,MaChiTietPhieuNhap,MaLoQuanLy)
SELECT lot,product,lot,CONCAT('SIM-L-',CONVERT(char(8),slot,112),'-',product) FROM #lots OPTION(MAXDOP 1,MAX_GRANT_PERCENT=0.1);
INSERT dbo.PhieuChuyenKho(MaPhieuChuyen,SoPhieuChuyen,MaKhoNguon,MaKhoDich,MaNhanVien,MaNhanVienNhan,TrangThai,NgayTao,NgayNhan,TongGiaTri)
SELECT transferId,CONCAT('SIM-C-',CONVERT(char(8),slot,112),'-',wh),1,wh,14,
 (SELECT MIN(MaNhanVien) FROM dbo.NhanVien WHERE MaCuaHang=s.store),'Received',
 DATEADD(hour,-4,CAST(slot AS datetime2)),DATEADD(hour,-1,CAST(slot AS datetime2)),SUM(cost*qty)
FROM #send s GROUP BY transferId,slot,wh,store OPTION(MAXDOP 1,MAX_GRANT_PERCENT=0.1);
INSERT dbo.PhanBoLoChuyen(MaPhieuChuyen,MaLo,MaSanPham,SoLuong)
SELECT transferId,lot,product,qty FROM #send OPTION(MAXDOP 1,MAX_GRANT_PERCENT=0.1);
INSERT dbo.TonKhoLo(MaKho,MaLo,SoLuong)
SELECT 1,lot,reserve FROM #lots UNION ALL SELECT wh,lot,reserve FROM #send OPTION(MAXDOP 1,MAX_GRANT_PERCENT=0.1);

SELECT 1 wh,CAST(NULL AS int) store,product,14 emp,CAST('PURCHASE_IN' AS varchar(20)) kind,qty delta,
 receipt,CAST(NULL AS int) transferId,CAST(NULL AS int) saleId,DATEADD(hour,-5,CAST(slot AS datetime2)) stamp,lot seq
INTO #events FROM #lots
UNION ALL SELECT 1,NULL,product,14,'TRANSFER_OUT',-qty,NULL,transferId,NULL,DATEADD(hour,-1,CAST(slot AS datetime2)),transferId FROM #send
UNION ALL SELECT wh,store,product,t.MaNhanVienNhan,'TRANSFER_IN',qty,NULL,transferId,NULL,DATEADD(hour,-1,CAST(slot AS datetime2)),transferId
 FROM #send s JOIN dbo.PhieuChuyenKho t ON t.MaPhieuChuyen=s.transferId
UNION ALL SELECT wh,store,product,seller,'SALE_OUT',-qty,NULL,NULL,saleId,sold,lineId FROM #sold
OPTION(MAXDOP 1,MAX_GRANT_PERCENT=0.1);
INSERT dbo.LichSuBienDongKho(MaBienDongKho,MaKho,MaCuaHang,MaSanPham,MaNhanVien,LoaiBienDong,SoLuongThayDoi,TonSauBienDong,MaPhieuNhap,MaPhieuChuyen,MaDonHangBan,MaKiemKe,ThoiDiemPhatSinh)
SELECT ROW_NUMBER() OVER(ORDER BY stamp,wh,product,seq),wh,store,product,emp,kind,delta,
 SUM(delta) OVER(PARTITION BY wh,product ORDER BY stamp,seq ROWS UNBOUNDED PRECEDING),
 receipt,transferId,saleId,NULL,stamp FROM #events OPTION(MAXDOP 1,MAX_GRANT_PERCENT=0.1);

IF EXISTS(SELECT 1 FROM dbo.LichSuBienDongKho WHERE TonSauBienDong<0) THROW 53105,'Negative balance',1;
SELECT MaKho,MaSanPham,SUM(SoLuongThayDoi) balance INTO #ledger FROM dbo.LichSuBienDongKho
 GROUP BY MaKho,MaSanPham OPTION(MAXDOP 1,MAX_GRANT_PERCENT=0.1);
DECLARE @diff int;
SELECT @diff=COUNT(*) FROM #ledger m FULL JOIN dbo.vw_TonKhoTheoKho t ON t.MaKho=m.MaKho AND t.MaSanPham=m.MaSanPham
 WHERE ISNULL(m.balance,0)<>ISNULL(t.TonGhiSo,0) OPTION(MAXDOP 1,MAX_GRANT_PERCENT=0.1);
IF @diff<>0
 OR (SELECT SUM(TongTien) FROM dbo.PhieuNhapHang)<>(SELECT SUM(TongGiaTri) FROM dbo.PhieuChuyenKho)+(SELECT SUM(reserve*cost) FROM #lots)
 OR (SELECT SUM(TongGiaTri) FROM dbo.PhieuChuyenKho)<>(SELECT SUM(qty*cost) FROM #sold)+(SELECT SUM(reserve*cost) FROM #send)
 THROW 53106,'Stock or cost reconciliation failed',1;
COMMIT;
SELECT COUNT(*) receipts,SUM(TongTien) intakeValue FROM dbo.PhieuNhapHang;
SELECT COUNT(*) transfers,SUM(TongGiaTri) transferValue FROM dbo.PhieuChuyenKho;
SELECT LoaiBienDong,COUNT(*) movements,SUM(SoLuongThayDoi) quantity,MIN(TonSauBienDong) minBalance
FROM dbo.LichSuBienDongKho GROUP BY LoaiBienDong OPTION(MAXDOP 1,MAX_GRANT_PERCENT=0.1);
SELECT COUNT(*) pairs,SUM(CASE WHEN KhaDung<=NguongThap THEN 1 ELSE 0 END) lowStock,SUM(TonGhiSo) unitsOnHand FROM dbo.vw_TonKhoTheoKho OPTION(MAXDOP 1,MAX_GRANT_PERCENT=0.1);
