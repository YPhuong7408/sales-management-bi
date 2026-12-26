import sql from 'mssql';
import { getAnalyticsPool, getAnalyticsSource } from '../config/db.js';
import { dashboardError, fillTrend } from './domain.js';

// Monetary aggregation stays in DECIMAL in SQL and travels as strings.
export const dashboardSql = `
DECLARE @branches TABLE(id INT PRIMARY KEY);
INSERT @branches SELECT MaCuaHang FROM dbo.CuaHang WHERE (@admin=1 OR MaCuaHang=@store) AND (@store IS NULL OR MaCuaHang=@store);
IF @store IS NOT NULL AND NOT EXISTS(SELECT 1 FROM @branches WHERE id=@store) THROW 55501,N'Chi nhanh ngoai pham vi.',1;
SELECT MaCuaHang AS id,TenCuaHang AS name FROM dbo.CuaHang WHERE @admin=1 OR MaCuaHang=@store ORDER BY TenCuaHang;

SELECT CONVERT(VARCHAR(40),COALESCE(SUM(TongTien),0)) AS revenue,COUNT(*) AS completedInPeriod
 FROM dbo.DonHangBan WHERE TrangThai='Completed' AND NgayHoanTat>=@start AND NgayHoanTat<@end AND MaCuaHang IN(SELECT id FROM @branches);
SELECT TrangThai AS status,COUNT(*) AS count FROM dbo.DonHangBan
 WHERE NgayTao>=@start AND NgayTao<@end AND MaCuaHang IN(SELECT id FROM @branches) GROUP BY TrangThai;
SELECT COUNT(*) AS count,CONVERT(VARCHAR(40),COALESCE(SUM(x.cost),0)) AS total FROM dbo.PhieuChuyenKho h JOIN dbo.Kho k ON k.MaKho=h.MaKhoDich
 OUTER APPLY(SELECT SUM(CONVERT(DECIMAL(38,2),b.SoLuong)*d.DonGiaNhap) AS cost FROM dbo.PhanBoLoChuyen b
 JOIN dbo.LoHang l ON l.MaLo=b.MaLo JOIN dbo.ChiTietPhieuNhap d ON d.MaChiTietPhieuNhap=l.MaChiTietPhieuNhap WHERE b.MaPhieuChuyen=h.MaPhieuChuyen) x
 WHERE h.TrangThai='Received' AND h.NgayNhan>=@start AND h.NgayNhan<@end AND k.MaCuaHang IN(SELECT id FROM @branches) OPTION(MAXDOP 1,MAX_GRANT_PERCENT=0.1);
SELECT (SELECT COUNT(*) FROM dbo.SanPham WHERE DangHoatDong=1) AS products,
 (SELECT COUNT(DISTINCT MaNhomSanPham) FROM dbo.SanPham WHERE DangHoatDong=1) AS categories,
 (SELECT COUNT(*) FROM dbo.KhachHang c WHERE @admin=1 AND @store IS NULL OR EXISTS(SELECT 1 FROM dbo.DonHangBan d WHERE d.MaKhachHang=c.MaKhachHang AND d.MaCuaHang IN(SELECT id FROM @branches))) AS customers,
 (SELECT COUNT(*) FROM dbo.NhanVien WHERE DangHoatDong=1 AND ((@admin=1 AND @store IS NULL) OR MaCuaHang IN(SELECT id FROM @branches))) AS employees,
 (SELECT COUNT(*) FROM dbo.CuaHang WHERE DangHoatDong=1 AND MaCuaHang IN(SELECT id FROM @branches)) AS branches;
SELECT CONVERT(VARCHAR(10),DATEADD(HOUR,7,NgayHoanTat),23) AS day,CONVERT(VARCHAR(40),SUM(TongTien)) AS revenue,COUNT(*) AS orders
 INTO #trend FROM dbo.DonHangBan WHERE TrangThai='Completed' AND NgayHoanTat>=@start AND NgayHoanTat<@end AND MaCuaHang IN(SELECT id FROM @branches)
 GROUP BY CONVERT(VARCHAR(10),DATEADD(HOUR,7,NgayHoanTat),23);
SELECT CASE WHEN @monthly=1 THEN LEFT(day,7) ELSE day END AS period,CONVERT(VARCHAR(40),SUM(CONVERT(DECIMAL(38,2),revenue))) AS revenue,SUM(orders) AS orders
 FROM #trend GROUP BY CASE WHEN @monthly=1 THEN LEFT(day,7) ELSE day END ORDER BY period;
SELECT TOP(5) p.MaSanPham AS id,p.MaHangHoa AS sku,p.TenSanPham AS name,p.DonViTinh AS unit,SUM(CONVERT(BIGINT,d.SoLuong)) AS quantity
 FROM dbo.ChiTietDonHangBan d JOIN dbo.DonHangBan h ON h.MaDonHangBan=d.MaDonHangBan JOIN dbo.SanPham p ON p.MaSanPham=d.MaSanPham
 WHERE h.TrangThai='Completed' AND h.NgayHoanTat>=@start AND h.NgayHoanTat<@end AND h.MaCuaHang IN(SELECT id FROM @branches)
 GROUP BY p.MaSanPham,p.MaHangHoa,p.TenSanPham,p.DonViTinh ORDER BY quantity DESC,p.MaSanPham
 OPTION (MAXDOP 1, MAX_GRANT_PERCENT=0.1); -- avoid an oversized memory grant on the local BI host
SELECT c.MaCuaHang AS id,c.TenCuaHang AS name,CONVERT(VARCHAR(40),COALESCE(SUM(d.TongTien),0)) AS revenue,COUNT(d.MaDonHangBan) AS orders
 FROM dbo.CuaHang c LEFT JOIN dbo.DonHangBan d ON d.MaCuaHang=c.MaCuaHang AND d.TrangThai='Completed' AND d.NgayHoanTat>=@start AND d.NgayHoanTat<@end
 WHERE @staff=0 AND c.MaCuaHang IN(SELECT id FROM @branches) GROUP BY c.MaCuaHang,c.TenCuaHang ORDER BY SUM(d.TongTien) DESC,c.MaCuaHang;
SELECT t.MaKho AS warehouseId,t.TenKho AS warehouseName,t.LoaiKho AS type,t.MaSanPham AS productId,t.MaHangHoa AS sku,t.TenSanPham AS name,t.DonViTinh AS unit,
 t.TonGhiSo AS onHand,t.GiuCho AS reserved,t.KhaDung AS available,CASE WHEN t.DaCauHinh=1 THEN t.NguongThap ELSE NULL END AS minimum,
 CASE WHEN t.DaCauHinh=0 THEN 'unconfigured' WHEN t.KhaDung<=t.NguongThap THEN 'red'
 WHEN t.KhaDung<=CEILING(CONVERT(DECIMAL(20,2),t.NguongThap)*1.2) THEN 'yellow' ELSE 'green' END AS level
 INTO #stock FROM dbo.vw_TonKhoTheoKho t WHERE t.MaCuaHang IN(SELECT id FROM @branches) OR (@admin=1 AND @store IS NULL AND t.LoaiKho='Central') OPTION(MAXDOP 1,MAX_GRANT_PERCENT=0.1);
SELECT type,level,COUNT(*) AS count,
 (SELECT COUNT(DISTINCT productId) FROM #stock WHERE level='red') AS lowProducts
 FROM #stock GROUP BY type,level;
SELECT unit,SUM(onHand) AS onHand,SUM(reserved) AS reserved,SUM(available) AS available,COUNT(*) AS items FROM #stock GROUP BY unit ORDER BY unit;
SELECT TOP(10) * FROM #stock WHERE level IN('red','yellow') ORDER BY CASE WHEN level='red' THEN 0 ELSE 1 END,
 CONVERT(DECIMAL(20,4),available)/NULLIF(minimum,0),available,warehouseId,productId;
SELECT TOP(5) h.MaDonHangBan AS id,h.SoDonHang AS code,COALESCE(c.HoTen,N'Khách lẻ') AS customer,s.TenCuaHang AS branch,
 h.TrangThai AS status,h.NgayTao AS createdAt,h.NgayHoanTat AS completedAt,CONVERT(VARCHAR(40),h.TongTien) AS total
 FROM dbo.DonHangBan h LEFT JOIN dbo.KhachHang c ON c.MaKhachHang=h.MaKhachHang JOIN dbo.CuaHang s ON s.MaCuaHang=h.MaCuaHang
 WHERE h.MaCuaHang IN(SELECT id FROM @branches) AND h.NgayTao>=@start AND h.NgayTao<@end ORDER BY h.NgayTao DESC,h.MaDonHangBan DESC OPTION (MAXDOP 1, MAX_GRANT_PERCENT=0.1);
SELECT TOP(5) h.MaPhieuChuyen AS id,h.SoPhieuChuyen AS code,k.TenKho AS destination,h.TrangThai AS status,h.NgayTao AS createdAt,h.NgayNhan AS receivedAt
 FROM dbo.PhieuChuyenKho h JOIN dbo.Kho k ON k.MaKho=h.MaKhoDich WHERE k.MaCuaHang IN(SELECT id FROM @branches)
 AND h.NgayTao>=@start AND h.NgayTao<@end ORDER BY h.NgayTao DESC,h.MaPhieuChuyen DESC;
SELECT TOP(5) n.MaNhanVien AS id,n.HoTen AS name,c.TenCuaHang AS branch,COUNT(*) AS orders,CONVERT(VARCHAR(40),SUM(h.TongTien)) AS revenue
 FROM dbo.DonHangBan h JOIN dbo.NhanVien n ON n.MaNhanVien=h.MaNhanVien JOIN dbo.CuaHang c ON c.MaCuaHang=h.MaCuaHang
 WHERE @staff=0 AND h.MaCuaHang IN(SELECT id FROM @branches) AND h.TrangThai='Completed' AND h.NgayHoanTat>=@start AND h.NgayHoanTat<@end
 GROUP BY n.MaNhanVien,n.HoTen,c.TenCuaHang ORDER BY SUM(h.TongTien) DESC,n.MaNhanVien OPTION (MAXDOP 1, MAX_GRANT_PERCENT=0.1);
DROP TABLE #trend; DROP TABLE #stock;
`;

export const centralDashboardSql = `
SELECT COUNT(*) AS count,CONVERT(VARCHAR(40),COALESCE(SUM(TongTien),0)) AS total
 FROM dbo.PhieuNhapHang WHERE MaCuaHang IS NULL AND TrangThai='Confirmed' AND NgayXacNhan>=@start AND NgayXacNhan<@end;
SELECT COUNT(*) AS count,CONVERT(VARCHAR(40),COALESCE(SUM(x.cost),0)) AS total FROM dbo.PhieuChuyenKho h
 OUTER APPLY(SELECT SUM(CONVERT(DECIMAL(38,2),b.SoLuong)*d.DonGiaNhap) AS cost FROM dbo.PhanBoLoChuyen b
 JOIN dbo.LoHang l ON l.MaLo=b.MaLo JOIN dbo.ChiTietPhieuNhap d ON d.MaChiTietPhieuNhap=l.MaChiTietPhieuNhap WHERE b.MaPhieuChuyen=h.MaPhieuChuyen) x
 WHERE h.TrangThai='Received' AND h.NgayNhan>=@start AND h.NgayNhan<@end OPTION(MAXDOP 1,MAX_GRANT_PERCENT=0.1);
SELECT (SELECT COUNT(*) FROM dbo.SanPham WHERE DangHoatDong=1) AS products,
 (SELECT COUNT(DISTINCT MaNhomSanPham) FROM dbo.SanPham WHERE DangHoatDong=1) AS categories,
 (SELECT COUNT(*) FROM dbo.CuaHang WHERE DangHoatDong=1) AS branches,
 __ACTIVE_REQUESTS__ AS activeRequests;
SELECT t.MaKho AS warehouseId,t.TenKho AS warehouseName,t.LoaiKho AS type,t.MaSanPham AS productId,t.MaHangHoa AS sku,t.TenSanPham AS name,t.DonViTinh AS unit,
 t.TonGhiSo AS onHand,t.GiuCho AS reserved,t.KhaDung AS available,CASE WHEN t.DaCauHinh=1 THEN t.NguongThap ELSE NULL END AS minimum,
 CASE WHEN t.DaCauHinh=0 THEN 'unconfigured' WHEN t.KhaDung<=t.NguongThap THEN 'red'
 WHEN t.KhaDung<=CEILING(CONVERT(DECIMAL(20,2),t.NguongThap)*1.2) THEN 'yellow' ELSE 'green' END AS level
 INTO #stock FROM dbo.vw_TonKhoTheoKho t WHERE t.LoaiKho='Central' OPTION(MAXDOP 1,MAX_GRANT_PERCENT=0.1);
SELECT type,level,COUNT(*) AS count,
 (SELECT COUNT(DISTINCT productId) FROM #stock WHERE level='red') AS lowProducts
 FROM #stock GROUP BY type,level;
SELECT unit,SUM(onHand) AS onHand,SUM(reserved) AS reserved,SUM(available) AS available,COUNT(*) AS items FROM #stock GROUP BY unit ORDER BY unit;
SELECT TOP(10) * FROM #stock WHERE level IN('red','yellow') ORDER BY CASE WHEN level='red' THEN 0 ELSE 1 END,
 CONVERT(DECIMAL(20,4),available)/NULLIF(minimum,0),available,warehouseId,productId;
SELECT TOP(5) h.MaPhieuChuyen AS id,h.SoPhieuChuyen AS code,k.TenKho AS destination,h.TrangThai AS status,h.NgayTao AS createdAt,h.NgayNhan AS receivedAt
 FROM dbo.PhieuChuyenKho h JOIN dbo.Kho k ON k.MaKho=h.MaKhoDich
 WHERE h.NgayTao>=@start AND h.NgayTao<@end ORDER BY h.NgayTao DESC,h.MaPhieuChuyen DESC;
SELECT TOP(5) h.MaPhieuNhap AS id,h.SoPhieuNhap AS code,k.TenKho AS warehouseName,n.HoTen AS employeeName,h.TrangThai AS status,h.NgayTao AS createdAt,h.NgayXacNhan AS confirmedAt,CONVERT(VARCHAR(40),h.TongTien) AS total
 FROM dbo.PhieuNhapHang h JOIN dbo.Kho k ON k.MaKho=h.MaKho JOIN dbo.NhanVien n ON n.MaNhanVien=h.MaNhanVien
 WHERE h.MaCuaHang IS NULL AND h.NgayTao>=@start AND h.NgayTao<@end ORDER BY h.NgayTao DESC,h.MaPhieuNhap DESC;
DROP TABLE #stock;
`;

export function createDashboardRepository(poolProvider = getAnalyticsPool) {
  return { async read(user, filters) {
    const isCentral = ['WarehouseManager', 'WarehouseStaff'].includes(user.role);
    // Enforce scope again for callers outside HTTP (scripts/tests).
    if (!['Admin','StoreManager','Staff','WarehouseManager','WarehouseStaff'].includes(user.role) ||
      (!isCentral && user.role !== 'Admin' && (!user.storeId || filters.storeId !== user.storeId)) ||
      (isCentral && filters.storeId !== null)) throw dashboardError('DASHBOARD_FORBIDDEN');
    const pool = await poolProvider();
    const target = (await pool.request().query("SELECT DB_NAME() AS name,HAS_PERMS_BY_NAME('dbo.LichSuBienDongKho','OBJECT','SELECT') AS movementsReadable")).recordset[0];
    if (target.name !== 'QuanLyBanHangBI' && target.name !== 'SalesBI_HistoryDemo_2026113002' && target.name !== 'SalesBI_Simulation_25M' && !/^SalesBI_WarehouseTest_\d+$/.test(target.name)) throw dashboardError('DASHBOARD_TARGET');
    // Backfill 05 assigns IDs in timestamp order, allowing a reverse index scan.
    const movementOrder = target.name === 'SalesBI_Simulation_25M' ? 'm.MaBienDongKho DESC' : 'm.ThoiDiemPhatSinh DESC,m.MaBienDongKho DESC';
    if (['SalesBI_HistoryDemo_2026113002', 'SalesBI_Simulation_25M'].includes(target.name) && getAnalyticsSource().mode !== 'simulation') throw dashboardError('DASHBOARD_TARGET');
    const bind = request => request.input('admin', sql.Bit, user.role === 'Admin').input('staff', sql.Bit, user.role === 'Staff')
      .input('store', sql.Int, filters.storeId).input('start', sql.DateTime2, filters.start).input('end', sql.DateTime2, filters.end).input('monthly', sql.Bit, filters.group === 'month');
    if (isCentral) {
      const requests = getAnalyticsSource().mode==='simulation' ? 'CAST(NULL AS int)' :
        "(SELECT COUNT(*) FROM dbo.QuyTrinhCapHang WHERE TrangThai IN('ManagerApproved','WarehouseReview','InsufficientStock','StockReserved','Prepared','PendingDispatchApproval','DispatchRejected','DispatchApproved','InTransit','Discrepancy'))";
      const r = (await bind(pool.request()).query(centralDashboardSql.replace('__ACTIVE_REQUESTS__',requests))).recordsets;
      let movements = [];
      if (target.movementsReadable === 1) movements = (await bind(pool.request()).query(`SELECT TOP(5) m.MaBienDongKho AS id,p.TenSanPham AS name,p.DonViTinh AS unit,k.TenKho AS warehouse,
        m.LoaiBienDong AS type,m.SoLuongThayDoi AS quantity,m.ThoiDiemPhatSinh AS at FROM dbo.LichSuBienDongKho m JOIN dbo.Kho k ON k.MaKho=m.MaKho JOIN dbo.SanPham p ON p.MaSanPham=m.MaSanPham
        WHERE k.LoaiKho='Central' AND m.ThoiDiemPhatSinh>=@start AND m.ThoiDiemPhatSinh<@end ORDER BY ${movementOrder} OPTION(MAXDOP 1, MAX_GRANT_PERCENT=0.1)`)).recordset;
      return { source: getAnalyticsSource(), filters: { from: filters.from, to: filters.to, group: filters.group, storeId: null }, updatedAt: new Date().toISOString(),
        scope: { role: user.role, location: 'Central', stores: [], centralIncluded: true },
        summary: { revenue: '0.00', completedInPeriod: 0, orderCount: 0, centralIntakes: r[0][0], branchReceipts: r[1][0], ...r[2][0], customers: 0, employees: 0 },
        statuses: [], trend: [], topProducts: [], branches: [], alerts: r[3], inventory: r[4], replenishment: r[5],
        recent: { sales: [], receipts: r[6], centralIntakes: r[7], movements }, employeeSales: [], capabilities: { movements: target.movementsReadable === 1, conversion: false, employeeKpi: false } };
    }
    const r = (await bind(pool.request()).query(dashboardSql)).recordsets;
    let movements = [];
    if (target.movementsReadable === 1) movements = (await bind(pool.request()).query(`SELECT TOP(5) m.MaBienDongKho AS id,p.TenSanPham AS name,p.DonViTinh AS unit,k.TenKho AS warehouse,
      m.LoaiBienDong AS type,m.SoLuongThayDoi AS quantity,m.ThoiDiemPhatSinh AS at FROM dbo.LichSuBienDongKho m JOIN dbo.Kho k ON k.MaKho=m.MaKho JOIN dbo.SanPham p ON p.MaSanPham=m.MaSanPham
      WHERE ((@admin=1 AND @store IS NULL) OR k.MaCuaHang=@store) AND m.ThoiDiemPhatSinh>=@start AND m.ThoiDiemPhatSinh<@end ORDER BY ${movementOrder} OPTION(MAXDOP 1, MAX_GRANT_PERCENT=0.1)`)).recordset;
    return { source: getAnalyticsSource(), filters: { from: filters.from, to: filters.to, group: filters.group, storeId: filters.storeId }, updatedAt: new Date().toISOString(),
      scope: { role: user.role, stores: r[0], centralIncluded: user.role === 'Admin' && filters.storeId === null },
      summary: { ...r[1][0], orderCount: r[2].reduce((sum,row) => sum + row.count,0), branchReceipts: r[3][0], ...r[4][0] },
      statuses: ['Draft','Processing','Completed','Cancelled','Returned'].map(status => ({ status, count: r[2].find(row => row.status === status)?.count ?? 0 })),
      trend: fillTrend(r[5], filters), topProducts: r[6], branches: r[7], alerts: r[8], inventory: r[9], replenishment: r[10],
      recent: { sales: r[11], receipts: r[12], movements }, employeeSales: r[13], capabilities: { movements: target.movementsReadable === 1, conversion: false, employeeKpi: false } };
  } };
}
export const dashboardRepository = createDashboardRepository();
