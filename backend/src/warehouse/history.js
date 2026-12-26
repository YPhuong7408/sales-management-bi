import express from 'express';
import sql from 'mssql';
import {getAnalyticsPool,getAnalyticsSource,selectAnalyticsView} from '../config/db.js';

export const stockHistory = express.Router();
stockHistory.use((req,res,next)=>{
  if (!/^\/view\/(sales25|history24)\//.test(req.url)) return res.sendStatus(404);
  return selectAnalyticsView(req,res,next);
});

async function scoped(user) {
  const central=['WarehouseManager','WarehouseStaff'].includes(user.role);
  const admin=user.role==='Admin';
  if (!admin && !central && !(Number.isInteger(user.storeId)&&user.storeId>0)) return null;
  const db=await getAnalyticsPool();
  return db.request().input('admin',sql.Bit,admin).input('central',sql.Bit,central)
    .input('store',sql.Int,central?null:user.storeId??null)
    .input('cost',sql.Bit,['Admin','StoreManager','WarehouseManager'].includes(user.role));
}
const visible='(@admin=1 OR (@central=1 AND k.LoaiKho=\'Central\') OR k.MaCuaHang=@store)';
const receives='(@admin=1 OR @central=1 OR k.MaCuaHang=@store)';
const tune='OPTION(MAXDOP 1,MAX_GRANT_PERCENT=0.1)';

stockHistory.get('/stock',async(req,res)=>{
  const r=await scoped(req.user);
  if(!r)return res.sendStatus(403);
  const rows=await r.query(`
    SELECT k.MaKho warehouseId,k.MaCuaHang storeId,k.TenKho warehouse,t.MaSanPham productId,t.MaHangHoa sku,t.TenSanPham name,
      t.DonViTinh unit,t.TonGhiSo onHand,t.GiuCho reserved,t.KhaDung available,
      CASE WHEN t.DaCauHinh=1 THEN t.NguongThap END minimum,
      CASE WHEN t.DaCauHinh=0 THEN 'unset' WHEN t.KhaDung<=t.NguongThap THEN 'low'
        WHEN t.KhaDung<=CEILING(t.NguongThap*1.2) THEN 'near' ELSE 'ok' END level
    FROM dbo.vw_TonKhoTheoKho t JOIN dbo.Kho k ON k.MaKho=t.MaKho WHERE ${visible}
    ORDER BY t.KhaDung,k.MaKho,t.MaSanPham ${tune}`);
  res.json({source:getAnalyticsSource(),data:rows.recordset});
});

stockHistory.get('/documents',async(req,res)=>{
  const r=await scoped(req.user);
  if(!r)return res.sendStatus(403);
  const rows=await r.query(`
    SELECT 'intake' kind,h.MaPhieuNhap id,h.SoPhieuNhap code,h.NgayXacNhan at,k.TenKho warehouse,
      CASE WHEN @cost=1 THEN CONVERT(varchar(40),h.TongTien) END amount,h.TrangThai status
    FROM dbo.PhieuNhapHang h JOIN dbo.Kho k ON k.MaKho=h.MaKho
    WHERE (@admin=1 OR @central=1) AND h.TrangThai='Confirmed'
    UNION ALL
    SELECT 'transfer',h.MaPhieuChuyen,h.SoPhieuChuyen,h.NgayNhan,k.TenKho,
      CASE WHEN @cost=1 THEN CONVERT(varchar(40),a.amount) END,h.TrangThai
    FROM dbo.PhieuChuyenKho h JOIN dbo.Kho k ON k.MaKho=h.MaKhoDich
    CROSS APPLY(SELECT SUM(CONVERT(decimal(12,0),b.SoLuong)*d.DonGiaNhap) amount
      FROM dbo.PhanBoLoChuyen b JOIN dbo.LoHang l ON l.MaLo=b.MaLo
      JOIN dbo.ChiTietPhieuNhap d ON d.MaChiTietPhieuNhap=l.MaChiTietPhieuNhap
      WHERE b.MaPhieuChuyen=h.MaPhieuChuyen) a
    WHERE ${receives} AND h.TrangThai='Received'
    ORDER BY at DESC,code ${tune}`);
  res.json({source:getAnalyticsSource(),data:rows.recordset});
});

stockHistory.get('/:kind/:id',async(req,res)=>{
  const {kind,id}=req.params;
  const product=Number(req.query.product);
  if(!['intake','transfer','stock'].includes(kind)||!/^\d{1,9}$/.test(id)||
      (kind==='stock'&&(!Number.isInteger(product)||product<1||product>2147483647)))return res.sendStatus(400);
  const r=await scoped(req.user);
  if(!r)return res.sendStatus(403);
  r.input('id',sql.Int,Number(id)).input('product',sql.Int,kind==='stock'?product:null);
  const join={
    intake:'JOIN dbo.PhieuNhapHang h ON h.MaPhieuNhap=d.MaPhieuNhap JOIN dbo.Kho k ON k.MaKho=h.MaKho',
    transfer:'JOIN dbo.PhanBoLoChuyen b ON b.MaLo=l.MaLo JOIN dbo.PhieuChuyenKho h ON h.MaPhieuChuyen=b.MaPhieuChuyen JOIN dbo.Kho k ON k.MaKho=h.MaKhoDich',
    stock:'JOIN dbo.TonKhoLo b ON b.MaLo=l.MaLo JOIN dbo.Kho k ON k.MaKho=b.MaKho',
  }[kind];
  const where={
    intake:"(@admin=1 OR @central=1) AND h.MaPhieuNhap=@id AND h.TrangThai='Confirmed'",
    transfer:receives+" AND h.MaPhieuChuyen=@id AND h.TrangThai='Received'",
    stock:visible+' AND k.MaKho=@id AND l.MaSanPham=@product AND b.SoLuong>0',
  }[kind];
  const result=await r.query(`
    SELECT l.MaLoQuanLy lot,p.MaHangHoa sku,p.TenSanPham name,p.DonViTinh unit,
      CONVERT(char(10),d.HanSuDung,23) expiry,${kind==='intake'?'d':'b'}.SoLuong quantity,
      CASE WHEN @cost=1 THEN CONVERT(varchar(40),d.DonGiaNhap) END cost
    FROM dbo.LoHang l JOIN dbo.ChiTietPhieuNhap d ON d.MaChiTietPhieuNhap=l.MaChiTietPhieuNhap
    JOIN dbo.SanPham p ON p.MaSanPham=l.MaSanPham ${join}
    WHERE ${where} ORDER BY d.HanSuDung,p.MaHangHoa ${tune};
    ${kind==='stock'?`SELECT m.LoaiBienDong kind,m.ThoiDiemPhatSinh at,m.SoLuongThayDoi quantity,m.TonSauBienDong balance,
       COALESCE(s.SoDonHang,c.SoPhieuChuyen,n.SoPhieuNhap) code
      FROM dbo.LichSuBienDongKho m JOIN dbo.Kho k ON k.MaKho=m.MaKho
      LEFT JOIN dbo.DonHangBan s ON s.MaDonHangBan=m.MaDonHangBan
      LEFT JOIN dbo.PhieuChuyenKho c ON c.MaPhieuChuyen=m.MaPhieuChuyen
      LEFT JOIN dbo.PhieuNhapHang n ON n.MaPhieuNhap=m.MaPhieuNhap
      WHERE ${visible} AND m.MaKho=@id AND m.MaSanPham=@product
      ORDER BY m.ThoiDiemPhatSinh DESC,m.MaBienDongKho DESC ${tune};`:''}`);
  res.json({lots:result.recordsets[0],moves:result.recordsets[1]??[]});
});
