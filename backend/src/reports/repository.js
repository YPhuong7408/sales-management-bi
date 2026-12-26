import sql from 'mssql';
import {getAnalyticsPool,getAnalyticsSource} from '../config/db.js';
import {reportError,reportFilters,seasonalInventoryFilters} from './domain.js';
const orderHeaders=`
SELECT h.MaDonHangBan AS id,h.MaCuaHang AS storeId,h.MaNhanVien AS employeeId,h.MaKhachHang AS customerId,h.NgayHoanTat AS completedAt,h.TongTien AS total INTO #Orders
 FROM dbo.DonHangBan h WHERE @salesReport=1 AND h.TrangThai='Completed' AND h.NgayHoanTat>=@start AND h.NgayHoanTat<@end AND (@store IS NULL OR h.MaCuaHang=@store);
`;
const salesBase=orderHeaders+`
SELECT h.id,h.storeId,h.employeeId,h.customerId,h.completedAt,d.MaSanPham AS productId,CONVERT(BIGINT,d.SoLuong) AS quantity,
 CONVERT(DECIMAL(38,2),CONVERT(DECIMAL(10,0),d.SoLuong)*d.DonGiaBan) AS gross,CONVERT(DECIMAL(38,2),d.TienGiamGia) AS discount,CONVERT(DECIMAL(38,2),d.ThanhTien) AS revenue
 INTO #Sales FROM #Orders h JOIN dbo.ChiTietDonHangBan d ON d.MaDonHangBan=h.id JOIN dbo.SanPham p ON p.MaSanPham=d.MaSanPham WHERE @category IS NULL OR p.MaNhomSanPham=@category OPTION (MAXDOP 1, MAX_GRANT_PERCENT=0.1);
`;
// Match the DW allocation before applying category filters. Only the 25-month
// database contains order-wide discounts. Keep the original operational query.
const simulationSales=orderHeaders+`
;WITH lines AS (
 SELECT h.*,d.MaSanPham productId,d.SoLuong,d.DonGiaBan,d.TienGiamGia,d.ThanhTien,
  SUM(d.ThanhTien) OVER(PARTITION BY h.id) lineSum,
  ROW_NUMBER() OVER(PARTITION BY h.id ORDER BY d.MaChiTietDonHangBan) rn,
  COUNT(*) OVER(PARTITION BY h.id) cnt
 FROM #Orders h JOIN dbo.ChiTietDonHangBan d ON d.MaDonHangBan=h.id
), shares AS (
 SELECT *,CONVERT(decimal(18,2),lineSum-total) AS reduction FROM lines
), rounded AS (
 SELECT *,CASE WHEN reduction=0 OR lineSum=0 THEN 0
  WHEN rn<cnt THEN ROUND(reduction*ThanhTien/NULLIF(lineSum,0),2) END part FROM shares
), allocated AS (
 SELECT *,CONVERT(decimal(18,2),COALESCE(part,reduction-COALESCE(SUM(part) OVER(PARTITION BY id),0))) share FROM rounded
)
SELECT a.id,a.storeId,a.employeeId,a.customerId,a.completedAt,a.productId,CONVERT(bigint,a.SoLuong) quantity,
 CONVERT(decimal(38,2),CONVERT(decimal(10,0),a.SoLuong)*a.DonGiaBan) gross,
 CONVERT(decimal(38,2),a.TienGiamGia+a.share) discount,CONVERT(decimal(38,2),a.ThanhTien-a.share) revenue
 INTO #Sales FROM allocated a JOIN dbo.SanPham p ON p.MaSanPham=a.productId
 WHERE @category IS NULL OR p.MaNhomSanPham=@category OPTION (MAXDOP 1, MAX_GRANT_PERCENT=0.1);
`;
const sources={
 sales:`SELECT CASE @group WHEN 'day' THEN CONVERT(VARCHAR(10),DATEADD(HOUR,7,completedAt),23) WHEN 'month' THEN CONVERT(VARCHAR(7),DATEADD(HOUR,7,completedAt),126) WHEN 'quarter' THEN CONCAT(YEAR(DATEADD(HOUR,7,completedAt)),'-Q',DATEPART(QUARTER,DATEADD(HOUR,7,completedAt))) ELSE CONVERT(VARCHAR(4),YEAR(DATEADD(HOUR,7,completedAt))) END AS period,COUNT(DISTINCT id) AS orders,SUM(gross) AS gross,SUM(discount) AS discount,SUM(revenue) AS revenue INTO #Report FROM #Sales GROUP BY CASE @group WHEN 'day' THEN CONVERT(VARCHAR(10),DATEADD(HOUR,7,completedAt),23) WHEN 'month' THEN CONVERT(VARCHAR(7),DATEADD(HOUR,7,completedAt),126) WHEN 'quarter' THEN CONCAT(YEAR(DATEADD(HOUR,7,completedAt)),'-Q',DATEPART(QUARTER,DATEADD(HOUR,7,completedAt))) ELSE CONVERT(VARCHAR(4),YEAR(DATEADD(HOUR,7,completedAt))) END OPTION (MAXDOP 1, MAX_GRANT_PERCENT=0.1);`,
 products:`SELECT p.MaSanPham AS id,p.MaHangHoa AS sku,p.TenSanPham AS name,n.TenNhomSanPham AS category,p.DonViTinh AS unit,COALESCE(SUM(s.quantity),0) AS quantity,COUNT(DISTINCT s.id) AS orders,COALESCE(SUM(s.discount),0) AS discount,COALESCE(SUM(s.revenue),0) AS revenue INTO #Report FROM dbo.SanPham p JOIN dbo.NhomSanPham n ON n.MaNhomSanPham=p.MaNhomSanPham LEFT JOIN #Sales s ON s.productId=p.MaSanPham WHERE (@category IS NULL OR p.MaNhomSanPham=@category) AND (p.DangHoatDong=1 OR s.productId IS NOT NULL) GROUP BY p.MaSanPham,p.MaHangHoa,p.TenSanPham,n.TenNhomSanPham,p.DonViTinh OPTION (MAXDOP 1, MAX_GRANT_PERCENT=0.1);`,
 employees:`SELECT s.employeeId AS id,s.storeId AS storeId,n.HoTen AS name,c.TenCuaHang AS branch,COUNT(DISTINCT s.id) AS orders,SUM(s.discount) AS discount,SUM(s.revenue) AS revenue INTO #Report FROM #Sales s JOIN dbo.NhanVien n ON n.MaNhanVien=s.employeeId JOIN dbo.CuaHang c ON c.MaCuaHang=s.storeId GROUP BY s.employeeId,s.storeId,n.HoTen,c.TenCuaHang OPTION (MAXDOP 1, MAX_GRANT_PERCENT=0.1);`,
 customers:`SELECT d.MaKhachHang AS customerId,MIN(d.NgayHoanTat) AS firstPurchase,MAX(d.NgayHoanTat) AS lastPurchase INTO #CustomerHistory FROM dbo.DonHangBan d WHERE d.TrangThai='Completed' AND d.MaKhachHang IS NOT NULL AND d.NgayHoanTat<@end AND (@store IS NULL OR d.MaCuaHang=@store) GROUP BY d.MaKhachHang;
 SELECT s.customerId,COUNT(DISTINCT s.id) AS orders,SUM(s.revenue) AS revenue INTO #CustomerPeriod FROM #Sales s GROUP BY s.customerId OPTION (MAXDOP 1, MAX_GRANT_PERCENT=0.1);
 SELECT c.MaKhachHang AS id,c.KyHieuKhachHang AS code,c.HoTen AS name,COALESCE(p.orders,0) AS orders,COALESCE(p.revenue,0) AS revenue,h.firstPurchase,h.lastPurchase,DATEDIFF(DAY,CONVERT(DATE,DATEADD(HOUR,7,h.lastPurchase)),CONVERT(DATE,@to)) AS daysSincePurchase,CASE WHEN h.customerId IS NULL THEN 'Never' WHEN COALESCE(p.orders,0)=0 THEN 'NoPurchase' WHEN h.firstPurchase>=@start THEN 'New' ELSE 'Returning' END AS segment
 INTO #Report FROM dbo.KhachHang c LEFT JOIN #CustomerHistory h ON h.customerId=c.MaKhachHang LEFT JOIN #CustomerPeriod p ON p.customerId=c.MaKhachHang WHERE h.customerId IS NOT NULL OR (@admin=1 AND @store IS NULL AND c.NgayTao<@end)
 UNION ALL SELECT NULL,N'KHACH_LE',N'Khách lẻ không có hồ sơ',orders,revenue,NULL,NULL,NULL,'Anonymous' FROM #CustomerPeriod WHERE customerId IS NULL;
 DROP TABLE #CustomerHistory;DROP TABLE #CustomerPeriod;`,
 purchases:`SELECT CONCAT('T:',h.MaPhieuChuyen,':',b.MaLo) AS id,'Transfer' AS sourceType,h.MaPhieuChuyen AS documentId,h.SoPhieuChuyen AS code,h.NgayNhan AS at,source.TenKho AS source,destination.TenKho AS destination,p.MaHangHoa AS sku,p.TenSanPham AS name,CONVERT(BIGINT,b.SoLuong) AS quantity,d.DonViTinhSnapshot AS unit,CONVERT(DECIMAL(38,2),CONVERT(DECIMAL(10,0),b.SoLuong)*d.DonGiaNhap) AS amount
 INTO #Report FROM dbo.PhieuChuyenKho h JOIN dbo.PhanBoLoChuyen b ON b.MaPhieuChuyen=h.MaPhieuChuyen JOIN dbo.LoHang l ON l.MaLo=b.MaLo JOIN dbo.ChiTietPhieuNhap d ON d.MaChiTietPhieuNhap=l.MaChiTietPhieuNhap JOIN dbo.SanPham p ON p.MaSanPham=b.MaSanPham JOIN dbo.Kho source ON source.MaKho=h.MaKhoNguon JOIN dbo.Kho destination ON destination.MaKho=h.MaKhoDich WHERE h.TrangThai='Received' AND h.NgayNhan>=@start AND h.NgayNhan<@end AND (@store IS NULL OR destination.MaCuaHang=@store) AND (@category IS NULL OR p.MaNhomSanPham=@category)
 UNION ALL
 SELECT CONCAT('P:',h.MaPhieuNhap,':',d.MaChiTietPhieuNhap) AS id,'CentralIntake' AS sourceType,h.MaPhieuNhap AS documentId,h.SoPhieuNhap AS code,h.NgayXacNhan AS at,N'Nguồn Vinamilk' AS source,k.TenKho AS destination,p.MaHangHoa AS sku,p.TenSanPham AS name,CONVERT(BIGINT,d.SoLuong) AS quantity,d.DonViTinhSnapshot AS unit,CONVERT(DECIMAL(38,2),d.ThanhTien) AS amount
 FROM dbo.PhieuNhapHang h JOIN dbo.ChiTietPhieuNhap d ON d.MaPhieuNhap=h.MaPhieuNhap JOIN dbo.SanPham p ON p.MaSanPham=d.MaSanPham JOIN dbo.Kho k ON k.MaKho=h.MaKho WHERE (@admin=1 OR @central=1) AND @store IS NULL AND h.MaCuaHang IS NULL AND h.TrangThai='Confirmed' AND h.NgayXacNhan>=@start AND h.NgayXacNhan<@end AND (@category IS NULL OR p.MaNhomSanPham=@category) OPTION(MAXDOP 1, MAX_GRANT_PERCENT=0.1);`,
 inventory:`SELECT t.MaKho AS warehouseId,t.MaSanPham AS productId,t.TenKho AS warehouse,t.MaHangHoa AS sku,t.TenSanPham AS name,t.DonViTinh AS unit,t.TonGhiSo AS onHand,t.GiuCho AS reserved,t.DangGiao AS shipping,t.KhaDung AS available,t.CoTheXuat AS usable,CASE WHEN t.DaCauHinh=1 THEN t.NguongThap END AS minimum,CASE WHEN t.DaCauHinh=1 THEN t.NguongCao END AS maximum,COALESCE(e.expiring,0) AS expiring,COALESCE(e.expired,0) AS expired INTO #Report FROM dbo.vw_TonKhoTheoKho t
 OUTER APPLY(SELECT SUM(CASE WHEN d.HanSuDung>=CONVERT(DATE,DATEADD(HOUR,7,SYSUTCDATETIME())) AND d.HanSuDung<=DATEADD(DAY,7,CONVERT(DATE,DATEADD(HOUR,7,SYSUTCDATETIME()))) THEN CONVERT(BIGINT,b.SoLuong) ELSE 0 END) AS expiring,SUM(CASE WHEN d.HanSuDung<CONVERT(DATE,DATEADD(HOUR,7,SYSUTCDATETIME())) THEN CONVERT(BIGINT,b.SoLuong) ELSE 0 END) AS expired FROM dbo.TonKhoLo b JOIN dbo.LoHang l ON l.MaLo=b.MaLo JOIN dbo.ChiTietPhieuNhap d ON d.MaChiTietPhieuNhap=l.MaChiTietPhieuNhap WHERE b.MaKho=t.MaKho AND l.MaSanPham=t.MaSanPham AND b.SoLuong>0) e
 WHERE ((@admin=1 AND @store IS NULL) OR (@central=1 AND t.LoaiKho='Central') OR (@central=0 AND t.MaCuaHang=@store)) AND (@category IS NULL OR t.MaNhomSanPham=@category)
 AND (@alert='' OR (@alert='low' AND t.DaCauHinh=1 AND t.CoTheXuat<t.NguongThap) OR (@alert='high' AND t.DaCauHinh=1 AND t.NguongCao IS NOT NULL AND t.KhaDung>t.NguongCao) OR (@alert='unconfigured' AND t.DaCauHinh=0) OR (@alert='expiring' AND e.expiring>0) OR (@alert='expired' AND e.expired>0)) OPTION(MAXDOP 1, MAX_GRANT_PERCENT=0.1);`,
};
const money=name=>`CONVERT(VARCHAR(40),${name}) AS ${name}`;
const projections={sales:`period,orders,${money('gross')},${money('discount')},${money('revenue')}`,products:`id,sku,name,category,unit,CONVERT(VARCHAR(40),quantity) AS quantity,orders,${money('discount')},${money('revenue')}`,employees:`id,storeId,name,branch,orders,${money('discount')},${money('revenue')}`,customers:`id,code,name,orders,${money('revenue')},CONVERT(VARCHAR(19),firstPurchase,126)+'Z' AS firstPurchase,CONVERT(VARCHAR(19),lastPurchase,126)+'Z' AS lastPurchase,daysSincePurchase,segment`,purchases:`id,sourceType,documentId,code,CONVERT(VARCHAR(19),at,126)+'Z' AS at,source,destination,sku,name,CONVERT(VARCHAR(40),quantity) AS quantity,unit,${money('amount')}`,inventory:`warehouseId,productId,warehouse,sku,name,unit,CONVERT(VARCHAR(40),onHand) AS onHand,CONVERT(VARCHAR(40),reserved) AS reserved,CONVERT(VARCHAR(40),shipping) AS shipping,CONVERT(VARCHAR(40),available) AS available,CONVERT(VARCHAR(40),usable) AS usable,minimum,maximum,CONVERT(VARCHAR(40),expiring) AS expiring,CONVERT(VARCHAR(40),expired) AS expired`};
function order(f){if(f.kind==='sales')return 'period';if(f.kind==='products')return f.sort==='slow'?'quantity,id':f.sort==='quantity'?'quantity DESC,id':'revenue DESC,id';if(f.kind==='customers')return f.sort==='inactive'?'lastPurchase,id':'revenue DESC,id';if(f.kind==='employees')return 'revenue DESC,id,storeId';if(f.kind==='purchases')return 'at DESC,id';return 'warehouseId,productId';}
export function createReportRepository(provider=getAnalyticsPool){
 async function pool(){const p=await provider(),name=(await p.request().query('SELECT DB_NAME() AS name')).recordset[0].name;if(name!=='QuanLyBanHangBI'&&name!=='SalesBI_HistoryDemo_2026113002'&&name!=='SalesBI_Simulation_25M'&&!/^SalesBI_WarehouseTest_\d+$/.test(name))throw reportError('REPORT_TARGET');if(['SalesBI_HistoryDemo_2026113002','SalesBI_Simulation_25M'].includes(name)&&getAnalyticsSource().mode!=='simulation')throw reportError('REPORT_TARGET');return p;}
 function permission(u,kind=null){const isCentral=u.role==='WarehouseManager';if(!['Admin','StoreManager','WarehouseManager'].includes(u.role)||(u.location==='Central'&&u.role==='StoreManager')||(isCentral&&kind&&!['purchases','inventory'].includes(kind))||(!isCentral&&u.role!=='Admin'&&(!Number.isSafeInteger(u.storeId)||u.storeId<1)))throw reportError('REPORT_FORBIDDEN');}
 return {
 async options(u){permission(u);const p=await pool();const isCentral=u.role==='WarehouseManager';const r=await p.request().input('admin',sql.Bit,u.role==='Admin').input('central',sql.Bit,isCentral).input('store',sql.Int,u.storeId??null).query('SELECT MaCuaHang AS id,TenCuaHang AS name,DangHoatDong AS active FROM dbo.CuaHang WHERE @central=0 AND (@admin=1 OR MaCuaHang=@store) ORDER BY TenCuaHang;SELECT MaNhomSanPham AS id,TenNhomSanPham AS name FROM dbo.NhomSanPham ORDER BY TenNhomSanPham');return {source:getAnalyticsSource(),stores:r.recordsets[0],categories:r.recordsets[1]};},
 async read(u,f,{exportAll=false}={}){
 permission(u,f.kind);if(u.role==='WarehouseManager'&&f.storeId!==null)throw reportError('REPORT_FORBIDDEN');if(u.role==='StoreManager'&&f.storeId!==u.storeId)throw reportError('REPORT_FORBIDDEN');
 // Revalidate public filter values even for direct repository callers.
 const validated=reportFilters({from:f.from,to:f.to,...(f.storeId!=null?{storeId:String(f.storeId)}:{}),...(f.categoryId!=null?{categoryId:String(f.categoryId)}:{}),group:f.group,sort:f.sort,alert:f.alert,page:String(f.page),pageSize:String(f.pageSize)},u,f.kind);
 const p=await pool(),extra=f.kind==='purchases'?`SELECT sourceType,COUNT(DISTINCT documentId) AS documents,CONVERT(VARCHAR(40),SUM(amount)) AS amount FROM #Report GROUP BY sourceType;`:f.kind==='inventory'?`SELECT unit,CONVERT(VARCHAR(40),SUM(onHand)) AS onHand,CONVERT(VARCHAR(40),SUM(reserved)) AS reserved,CONVERT(VARCHAR(40),SUM(available)) AS available,CONVERT(VARCHAR(40),SUM(expiring)) AS expiring,CONVERT(VARCHAR(40),SUM(expired)) AS expired FROM #Report GROUP BY unit ORDER BY unit;`:'SELECT NULL AS unit WHERE 1=0;';
 const r=(await p.request().input('salesReport',sql.Bit,!['inventory','purchases'].includes(validated.kind)).input('admin',sql.Bit,u.role==='Admin').input('central',sql.Bit,u.role==='WarehouseManager').input('store',sql.Int,validated.storeId).input('category',sql.Int,validated.categoryId).input('group',sql.VarChar(10),validated.group).input('alert',sql.VarChar(15),validated.alert).input('start',sql.DateTime2,validated.start).input('end',sql.DateTime2,validated.end).input('to',sql.VarChar(10),validated.to).input('offset',sql.Int,exportAll?0:(validated.page-1)*validated.pageSize).input('limit',sql.Int,exportAll?10001:validated.pageSize).query(`SET NOCOUNT ON;
 IF @store IS NOT NULL AND NOT EXISTS(SELECT 1 FROM dbo.CuaHang WHERE MaCuaHang=@store) THROW 55511,'Invalid report branch',1;
 IF @category IS NOT NULL AND NOT EXISTS(SELECT 1 FROM dbo.NhomSanPham WHERE MaNhomSanPham=@category) THROW 55511,'Invalid report category',1;
 DROP TABLE IF EXISTS #Report;DROP TABLE IF EXISTS #Orders;DROP TABLE IF EXISTS #Sales;
 ${p.config?.database==='SalesBI_Simulation_25M' && !['inventory','purchases'].includes(validated.kind) ? simulationSales : salesBase}
 ${sources[validated.kind]}
 SELECT COUNT(*) AS total FROM #Report;
 SELECT ${projections[validated.kind]} FROM #Report ORDER BY ${order(validated)} OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY ${validated.kind==='purchases'?'OPTION (MAXDOP 1, MAX_GRANT_PERCENT=0.1, RECOMPILE)':''};
 SELECT COUNT(DISTINCT id) AS orders,CONVERT(VARCHAR(40),COALESCE(SUM(gross),0)) AS gross,CONVERT(VARCHAR(40),COALESCE(SUM(discount),0)) AS discount,CONVERT(VARCHAR(40),COALESCE(SUM(revenue),0)) AS revenue FROM #Sales OPTION (MAXDOP 1, MAX_GRANT_PERCENT=0.1);
 SELECT CASE WHEN @category IS NULL THEN CONVERT(VARCHAR(40),COALESCE(SUM(CONVERT(DECIMAL(38,2),total)),0)) END AS headerRevenue,CASE WHEN @category IS NULL THEN COUNT(*) END AS headerOrders FROM #Orders;
 ${extra}
 SELECT CONVERT(VARCHAR(19),SYSUTCDATETIME(),126)+'Z' AS updatedAt;
 DROP TABLE #Report;DROP TABLE #Sales;DROP TABLE #Orders;`)).recordsets;
 if(exportAll&&r[0][0].total>10000)throw reportError('REPORT_TOO_MANY');
 const sum=r[2][0],header=r[3][0].headerRevenue;const exact=s=>BigInt(s.replace('.',''));
 return {source:getAnalyticsSource(),kind:validated.kind,filters:{from:validated.from,to:validated.to,storeId:validated.storeId,categoryId:validated.categoryId,group:validated.group,sort:validated.sort,alert:validated.alert},data:r[1],pagination:{page:exportAll?1:validated.page,pageSize:exportAll?r[1].length:validated.pageSize,total:r[0][0].total},summary:['inventory','purchases'].includes(validated.kind)?null:sum,reconciliation:['inventory','purchases'].includes(validated.kind)?null:{headerRevenue:header,lineRevenue:sum.revenue,headerOrders:r[3][0].headerOrders,lineOrders:sum.orders,matches:header===null?null:exact(header)===exact(sum.revenue)&&r[3][0].headerOrders===sum.orders},breakdown:r[4],updatedAt:r[5][0].updatedAt,timeBasis:validated.kind==='inventory'?'current':'period',centralIncluded:u.role==='WarehouseManager'||(u.role==='Admin'&&validated.storeId===null)};
 },
 async seasonalInventory(u,filters){
  permission(u,'sales');
  const f=seasonalInventoryFilters({eventName:filters.eventName,eventFrom:filters.eventFrom,eventTo:filters.eventTo,referenceFrom:filters.referenceFrom,referenceTo:filters.referenceTo,...(filters.storeId!=null?{storeId:String(filters.storeId)}:{}),...(filters.categoryId!=null?{categoryId:String(filters.categoryId)}:{})},u);
  const p=await pool();
  const result=await p.request().input('store',sql.Int,f.storeId).input('category',sql.Int,f.categoryId)
   .input('start',sql.DateTime2,f.referenceStart).input('end',sql.DateTime2,f.referenceEnd).input('eventDays',sql.Int,f.eventDays)
   .query(`DROP TABLE IF EXISTS #Demand;
   SELECT h.MaCuaHang AS storeId,d.MaSanPham AS productId,SUM(CONVERT(DECIMAL(38,4),d.SoLuong)) AS sold INTO #Demand
    FROM dbo.DonHangBan h JOIN dbo.ChiTietDonHangBan d ON d.MaDonHangBan=h.MaDonHangBan JOIN dbo.SanPham p ON p.MaSanPham=d.MaSanPham
    WHERE h.TrangThai='Completed' AND h.NgayHoanTat>=@start AND h.NgayHoanTat<@end AND (@store IS NULL OR h.MaCuaHang=@store) AND (@category IS NULL OR p.MaNhomSanPham=@category)
    GROUP BY h.MaCuaHang,d.MaSanPham;
   SELECT t.MaKho AS warehouseId,t.MaCuaHang AS storeId,t.TenKho AS warehouse,t.MaHangHoa AS sku,t.TenSanPham AS name,t.DonViTinh AS unit,
    CONVERT(VARCHAR(40),t.CoTheXuat) AS available,CONVERT(VARCHAR(40),d.sold) AS referenceSold,
    DATEDIFF(DAY,@start,@end) AS referenceDays,@eventDays AS eventDays,
    CONVERT(VARCHAR(40),CEILING(d.sold*@eventDays/NULLIF(DATEDIFF(DAY,@start,@end),0))) AS expectedDemand,
    CONVERT(VARCHAR(40),CEILING(d.sold*@eventDays/NULLIF(DATEDIFF(DAY,@start,@end),0))-t.KhaDung) AS suggestedQuantity
   FROM #Demand d JOIN dbo.CuaHang c ON c.MaCuaHang=d.storeId AND c.DangHoatDong=1 JOIN dbo.vw_TonKhoTheoKho t ON t.MaCuaHang=d.storeId AND t.MaSanPham=d.productId
   WHERE t.CoTheXuat<CEILING(d.sold*@eventDays/NULLIF(DATEDIFF(DAY,@start,@end),0))
   ORDER BY CEILING(d.sold*@eventDays/NULLIF(DATEDIFF(DAY,@start,@end),0))-t.CoTheXuat DESC,t.MaCuaHang,t.MaSanPham;
   SELECT COUNT(*) AS productCount
   FROM #Demand d JOIN dbo.CuaHang c ON c.MaCuaHang=d.storeId AND c.DangHoatDong=1 JOIN dbo.vw_TonKhoTheoKho t ON t.MaCuaHang=d.storeId AND t.MaSanPham=d.productId
   WHERE t.CoTheXuat<CEILING(d.sold*@eventDays/NULLIF(DATEDIFF(DAY,@start,@end),0));
   SELECT COUNT(*) AS historicalProducts FROM #Demand;
   DROP TABLE #Demand;`);
  return {event:{name:f.eventName,from:f.eventFrom,to:f.eventTo,days:f.eventDays},reference:{from:f.referenceFrom,to:f.referenceTo,days:f.referenceDays},
   filters:{storeId:f.storeId,categoryId:f.categoryId},data:result.recordsets[0],summary:result.recordsets[1][0],historicalProducts:result.recordsets[2][0].historicalProducts,
   updatedAt:new Date().toISOString(),note:'Ước tính tuyến tính từ doanh số Completed trong kỳ tham chiếu; đây là gợi ý theo dữ liệu lịch sử, không phải dự báo AI.'};
 },
 };
}
export const reportRepository=createReportRepository();
