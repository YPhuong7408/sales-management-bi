import sql from 'mssql';
import { getPool } from '../config/db.js';
import { warehouseError } from './domain.js';

const allowed = `(@admin=1 OR k.MaCuaHang=@store OR (k.LoaiKho='Central' AND EXISTS(SELECT 1 FROM dbo.QuyenKho q
  WHERE q.MaKho=k.MaKho AND q.MaTaiKhoan=@account AND q.HanhDong IN('Read','Transfer'))))`;

export function createWarehouseRepository(poolProvider = getPool) {
  async function pool() {
    const connection = await poolProvider();
    const result = (await connection.request().query(`SELECT DB_NAME() AS name,
      CASE WHEN OBJECT_ID('dbo.TonKho','V') IS NOT NULL AND (OBJECT_ID('dbo.usp_ThaoTacCapHangV2','P') IS NOT NULL OR OBJECT_ID('dbo.usp_ThaoTacPhieuChuyenKho','P') IS NOT NULL) THEN 1 ELSE 0 END AS ready`)).recordset[0];
    if (result.name !== 'QuanLyBanHangBI' && !/^SalesBI_WarehouseTest_\d+$/.test(result.name)) throw warehouseError('WAREHOUSE_TARGET');
    if (!result.ready) throw warehouseError('WAREHOUSE_NOT_READY');
    return connection;
  }
  function scoped(request, user) {
    return request.input('admin', sql.Bit, user.role === 'Admin').input('manager', sql.Bit, ['StoreManager', 'WarehouseManager'].includes(user.role)).input('store', sql.Int, user.storeId ?? null)
      .input('account', sql.Int, user.id ?? null);
  }
  async function atomic(work) {
    const transaction = new sql.Transaction(await pool());
    await transaction.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
    try {
      const result = await work(transaction);
      await transaction.commit();
      return result;
    } catch (error) {
      await transaction.rollback().catch(() => {});
      throw error;
    }
  }
  function admin(user) {
    if (user.role !== 'Admin') throw warehouseError('WAREHOUSE_FORBIDDEN');
  }
  async function log(transaction, user, kind, id, action, data) {
    await new sql.Request(transaction).input('kind', sql.VarChar(30), kind).input('id', sql.Int, id)
      .input('action', sql.VarChar(30), action).input('account', sql.Int, user.id ?? null)
      .input('employee', sql.Int, user.employeeId ?? null).input('actor', sql.VarChar(20), user.localAdmin ? 'LocalAdmin' : 'Account')
      .input('data', sql.NVarChar(2000), JSON.stringify(data)).query(`INSERT dbo.NhatKyKho(LoaiDoiTuong,MaDoiTuong,HanhDong,MaTaiKhoan,MaNhanVien,LoaiTacNhan,DuLieu)
        VALUES(@kind,@id,@action,@account,@employee,@actor,@data)`);
  }
  async function warehouses(user) {
    return (await scoped((await pool()).request(), user).query(`SELECT k.MaKho AS id,k.KyHieuKho AS code,k.TenKho AS name,
      k.LoaiKho AS type,k.MaCuaHang AS storeId,k.DiaChi AS address,k.DangHoatDong AS active,
      CONVERT(BIT,CASE WHEN OBJECT_ID('dbo.usp_ThaoTacCapHangV2','P') IS NOT NULL OR OBJECT_ID('dbo.usp_ThaoTacPhieuChuyenKho','P') IS NOT NULL THEN 1 ELSE 0 END) AS transfersReady
      FROM dbo.Kho k WHERE ${allowed} ORDER BY k.LoaiKho DESC,k.MaKho`)).recordset;
  }
  return {
    warehouses,
    async updateWarehouse(user, id, data) {
      admin(user);
      await atomic(async transaction => {
        const result = await new sql.Request(transaction).input('id', sql.Int, id).input('name', sql.NVarChar(150), data.name)
          .input('address', sql.NVarChar(255), data.address || null).query('UPDATE dbo.Kho SET TenKho=@name,DiaChi=@address WHERE MaKho=@id;');
        if (!result.rowsAffected[0]) throw warehouseError('WAREHOUSE_NOT_FOUND');
        await log(transaction, user, 'Warehouse', id, 'Update', data);
      });
    },
    async permissions(user) {
      admin(user);
      const result = await (await pool()).request().query(`SELECT a.MaTaiKhoan AS id,n.HoTen AS name,n.MaCuaHang AS storeId,v.KyHieuVaiTro AS role
        FROM dbo.TaiKhoan a JOIN dbo.NhanVien n ON n.MaNhanVien=a.MaNhanVien JOIN dbo.VaiTro v ON v.MaVaiTro=a.MaVaiTro
        WHERE a.DangHoatDong=1 AND n.DangHoatDong=1;
        SELECT MaTaiKhoan AS accountId,MaKho AS warehouseId,HanhDong AS action FROM dbo.QuyenKho`);
      return { accounts: result.recordsets[0], grants: result.recordsets[1] };
    },
    async permission(user, warehouseId, accountId, action, enabled) {
      admin(user);
      if (['Transfer', 'Receive'].includes(action)) {
        const ready = (await (await pool()).request().query("SELECT CASE WHEN OBJECT_ID('dbo.usp_ThaoTacCapHangV2','P') IS NULL AND OBJECT_ID('dbo.usp_ThaoTacPhieuChuyenKho','P') IS NULL THEN 0 ELSE 1 END AS ready")).recordset[0].ready;
        if (!ready) throw warehouseError('WAREHOUSE_TRANSFERS_NOT_READY');
      }
      await atomic(async transaction => {
        await new sql.Request(transaction).input('warehouse', sql.Int, warehouseId).input('account', sql.Int, accountId)
          .input('action', sql.VarChar(30), action).input('enabled', sql.Bit, enabled).query(`
          IF NOT EXISTS(SELECT 1 FROM dbo.Kho WHERE MaKho=@warehouse AND DangHoatDong=1 AND (@action='Read' OR (@action IN('Transfer','Purchase') AND LoaiKho='Central') OR (@action='Receive' AND LoaiKho='Branch')))
            OR NOT EXISTS(SELECT 1 FROM dbo.TaiKhoan a JOIN dbo.NhanVien n ON n.MaNhanVien=a.MaNhanVien WHERE a.MaTaiKhoan=@account AND (@enabled=0 OR (a.DangHoatDong=1 AND n.DangHoatDong=1)))
            THROW 55105,N'Kho hoac tai khoan khong hop le.',1;
          IF @enabled=1 AND @action='Receive' AND NOT EXISTS(SELECT 1 FROM dbo.TaiKhoan a JOIN dbo.NhanVien n ON n.MaNhanVien=a.MaNhanVien JOIN dbo.Kho k ON k.MaCuaHang=n.MaCuaHang WHERE a.MaTaiKhoan=@account AND k.MaKho=@warehouse)
            THROW 55105,N'Quyen nhan chi cap cho nhan vien tai chi nhanh.',1;
          IF @enabled=1 AND @action='Purchase' AND NOT EXISTS(SELECT 1 FROM dbo.TaiKhoan a JOIN dbo.NhanVien n ON n.MaNhanVien=a.MaNhanVien JOIN dbo.PhanCongKhoTong pc ON pc.MaTaiKhoan=a.MaTaiKhoan AND pc.MaKho=@warehouse AND pc.DangHoatDong=1 WHERE a.MaTaiKhoan=@account AND a.DangHoatDong=1 AND n.DangHoatDong=1 AND n.MaCuaHang IS NULL)
            THROW 55105,N'Quyen nhap chi cap cho tai khoan duoc phan cong kho tong.',1;
          IF @enabled=1 AND NOT EXISTS(SELECT 1 FROM dbo.QuyenKho WITH(UPDLOCK,HOLDLOCK) WHERE MaKho=@warehouse AND MaTaiKhoan=@account AND HanhDong=@action)
            INSERT dbo.QuyenKho(MaKho,MaTaiKhoan,HanhDong) VALUES(@warehouse,@account,@action);
          IF @enabled=0 DELETE dbo.QuyenKho WHERE MaKho=@warehouse AND MaTaiKhoan=@account AND HanhDong=@action;`);
        await log(transaction, user, 'Permission', warehouseId, enabled ? 'Grant' : 'Revoke', { accountId, action });
      });
    },
    async unit(user, productId, unit) {
      admin(user);
      await atomic(async transaction => {
        const result = await new sql.Request(transaction).input('id', sql.Int, productId).input('unit', sql.NVarChar(30), unit)
          .query(`IF EXISTS(SELECT 1 FROM dbo.ChiTietPhieuNhap WITH(UPDLOCK,HOLDLOCK) WHERE MaSanPham=@id)
            OR EXISTS(SELECT 1 FROM dbo.ChiTietDonHangBan WITH(UPDLOCK,HOLDLOCK) WHERE MaSanPham=@id)
            THROW 55110,N'San pham da co chung tu, can doi soat truoc khi doi don vi.',1;
            UPDATE dbo.SanPham SET DonViTinh=@unit WHERE MaSanPham=@id;`);
        if (!result.rowsAffected.at(-1)) throw warehouseError('WAREHOUSE_NOT_FOUND');
        await log(transaction, user, 'ProductUnit', productId, 'Update', { unit });
      });
    },
    async inventory(user, { warehouseId, search, categoryId, alert, page, pageSize }) {
      const filter = `FROM dbo.vw_TonKhoTheoKho t JOIN dbo.Kho k ON k.MaKho=t.MaKho
        OUTER APPLY(SELECT
          COALESCE(SUM(CASE WHEN DATEDIFF(DAY,CONVERT(DATE,DATEADD(HOUR,7,SYSUTCDATETIME())),d.HanSuDung) BETWEEN 0 AND 7 THEN CONVERT(BIGINT,b.SoLuong) ELSE 0 END),0) AS expiringQuantity,
          COALESCE(SUM(CASE WHEN d.HanSuDung<CONVERT(DATE,DATEADD(HOUR,7,SYSUTCDATETIME())) THEN CONVERT(BIGINT,b.SoLuong) ELSE 0 END),0) AS expiredQuantity,
          MIN(d.HanSuDung) AS nearestExpiry
          FROM dbo.TonKhoLo b JOIN dbo.LoHang l ON l.MaLo=b.MaLo JOIN dbo.ChiTietPhieuNhap d ON d.MaChiTietPhieuNhap=l.MaChiTietPhieuNhap
          WHERE b.MaKho=t.MaKho AND l.MaSanPham=t.MaSanPham AND b.SoLuong>0) e
        WHERE ${allowed} AND (@warehouse IS NULL OR t.MaKho=@warehouse) AND (@category IS NULL OR t.MaNhomSanPham=@category)
        AND (t.TenSanPham LIKE N'%'+@search+'%' OR t.MaHangHoa LIKE '%'+@search+'%')
        AND (@alert='' OR (@alert='low' AND t.DaCauHinh=1 AND t.KhaDung<t.NguongThap)
        OR (@alert='high' AND t.DaCauHinh=1 AND t.NguongCao IS NOT NULL AND t.KhaDung>t.NguongCao) OR (@alert='unconfigured' AND t.DaCauHinh=0) OR (@alert='expiring' AND e.expiringQuantity>0) OR (@alert='expired' AND e.expiredQuantity>0))`;
      const result = await scoped((await pool()).request(), user).input('warehouse', sql.Int, warehouseId).input('category', sql.Int, categoryId)
        .input('search', sql.NVarChar(160), search).input('alert', sql.VarChar(20), alert)
        .input('offset', sql.Int, (page - 1) * pageSize).input('size', sql.Int, pageSize + 1)
        .query(`SELECT COUNT(*) AS total ${filter};
          SELECT t.MaKho AS warehouseId,t.MaCuaHang AS storeId,t.TenKho AS warehouseName,t.MaSanPham AS productId,t.MaHangHoa AS sku,t.TenSanPham AS name,t.DonViTinh AS unit,
          t.TonGhiSo AS stock,t.GiuCho AS reserved,t.DangGiao AS shipping,t.KhaDung AS available,t.CoTheXuat AS usable,
          t.NguongThap AS minimum,t.NguongCao AS maximum,t.DaCauHinh AS configured,
          e.expiringQuantity,e.expiredQuantity,CONVERT(VARCHAR(10),e.nearestExpiry,23) AS nearestExpiry,
          DATEDIFF(DAY,CONVERT(DATE,DATEADD(HOUR,7,SYSUTCDATETIME())),e.nearestExpiry) AS daysUntilExpiry ${filter}
          ORDER BY t.MaKho,t.TenSanPham,t.MaSanPham OFFSET @offset ROWS FETCH NEXT @size ROWS ONLY`);
      const data = result.recordsets[1].map(row => ({ ...row, stock: Number(row.stock), reserved: Number(row.reserved),
        shipping: Number(row.shipping), available: Number(row.available), usable: Number(row.usable), expiringQuantity: Number(row.expiringQuantity), expiredQuantity: Number(row.expiredQuantity) }));
      return { data, total: result.recordsets[0][0].total, page, pageSize };
    },
    async lots(user, warehouseId, productId) {
      return (await scoped((await pool()).request(), user).input('warehouse', sql.Int, warehouseId).input('product', sql.Int, productId)
        .query(`SELECT l.MaLo AS id,l.MaLoQuanLy AS code,t.SoLuong AS quantity,
          CONVERT(VARCHAR(10),d.HanSuDung,23) AS expiry,DATEDIFF(DAY,CONVERT(DATE,DATEADD(HOUR,7,SYSUTCDATETIME())),d.HanSuDung) AS daysUntilExpiry,d.DonViTinhSnapshot AS unit,h.SoPhieuNhap AS sourceDocument
          FROM dbo.TonKhoLo t JOIN dbo.Kho k ON k.MaKho=t.MaKho JOIN dbo.LoHang l ON l.MaLo=t.MaLo
          JOIN dbo.ChiTietPhieuNhap d ON d.MaChiTietPhieuNhap=l.MaChiTietPhieuNhap JOIN dbo.PhieuNhapHang h ON h.MaPhieuNhap=d.MaPhieuNhap
          WHERE t.MaKho=@warehouse AND l.MaSanPham=@product AND ${allowed} ORDER BY d.HanSuDung,l.MaLo`)).recordset;
    },
    async movements(user, { warehouseId, productId, lotId, kind, page, pageSize }) {
      const connection = await pool();
      const access = await scoped(connection.request(), user).input('warehouse', sql.Int, warehouseId)
        .query(`SELECT k.MaKho FROM dbo.Kho k WHERE k.MaKho=@warehouse AND ${allowed}`);
      if (!access.recordset.length) throw warehouseError('WAREHOUSE_NOT_FOUND');
      const hasCounts=(await connection.request().query("SELECT CASE WHEN COL_LENGTH('dbo.LichSuBienDongKho','MaKiemKe') IS NULL THEN 0 ELSE 1 END AS ready")).recordset[0].ready;
      const countCode=hasCounts?",CASE WHEN m.MaKiemKe IS NOT NULL THEN CONCAT('KK_',m.MaKiemKe) END":'';
      const result = await scoped(connection.request(), user)
        .input('warehouse', sql.Int, warehouseId).input('product', sql.Int, productId).input('lot', sql.Int, lotId)
        .input('kind', sql.VarChar(15), kind).input('offset', sql.Int, (page - 1) * pageSize).input('size', sql.Int, pageSize + 1)
        .query(`SELECT CONVERT(VARCHAR(20),m.MaBienDongKho) AS id,m.LoaiBienDong AS kind,
          m.SoLuongThayDoi AS quantity,m.TonSauBienDong AS lotBalance,
          CONVERT(VARCHAR(19),m.ThoiDiemPhatSinh,126)+'Z' AS occurredAt,l.MaLo AS lotId,l.MaLoQuanLy AS lotCode,
          COALESCE(h.SoPhieuNhap,c.SoPhieuChuyen,s.SoDonHang,CONVERT(VARCHAR(30),m.MaPhieuDieuChinh)${countCode}) AS documentCode,
          c.MaPhieuChuyen AS transferId,s.MaDonHangBan AS saleId,
          origin.SoPhieuNhap AS sourceDocument
          FROM dbo.LichSuBienDongKho m JOIN dbo.Kho k ON k.MaKho=m.MaKho JOIN dbo.LoHang l ON l.MaLo=m.MaLo
          JOIN dbo.ChiTietPhieuNhap d ON d.MaChiTietPhieuNhap=l.MaChiTietPhieuNhap
          JOIN dbo.PhieuNhapHang origin ON origin.MaPhieuNhap=d.MaPhieuNhap
          LEFT JOIN dbo.PhieuNhapHang h ON h.MaPhieuNhap=m.MaPhieuNhap
          LEFT JOIN dbo.PhieuChuyenKho c ON c.MaPhieuChuyen=m.MaPhieuChuyen
          LEFT JOIN dbo.DonHangBan s ON s.MaDonHangBan=m.MaDonHangBan
          WHERE m.MaKho=@warehouse AND m.MaSanPham=@product AND (@lot IS NULL OR m.MaLo=@lot)
          AND (@kind='' OR m.LoaiBienDong=@kind) AND ${allowed}
          ORDER BY m.ThoiDiemPhatSinh DESC,m.MaBienDongKho DESC OFFSET @offset ROWS FETCH NEXT @size ROWS ONLY`);
      return { data: result.recordset.slice(0, pageSize), page, pageSize, hasNext: result.recordset.length > pageSize };
    },
    async threshold(user, warehouseId, productId, minimum, maximum) {
      const isStoreMgr = user.role === 'StoreManager';
      const isCentralMgr = user.role === 'WarehouseManager';
      if (!['Admin','StoreManager','WarehouseManager'].includes(user.role) || (isStoreMgr && (!Number.isSafeInteger(user.storeId)||user.storeId<1)) || (isCentralMgr && (!Number.isSafeInteger(user.warehouseId)||user.warehouseId<1))) throw warehouseError('WAREHOUSE_FORBIDDEN');
      await atomic(async transaction => {
        await new sql.Request(transaction).input('warehouse', sql.Int, warehouseId).input('product', sql.Int, productId)
          .input('minimum', sql.Int, minimum).input('maximum', sql.Int, maximum).input('store',sql.Int,user.storeId??null)
          .input('centralWarehouse', sql.Int, isCentralMgr ? user.warehouseId : null)
          .input('admin',sql.Bit,user.role==='Admin').query(`
          IF NOT EXISTS(SELECT 1 FROM dbo.Kho WHERE MaKho=@warehouse AND DangHoatDong=1 AND (@admin=1 OR (@store IS NOT NULL AND LoaiKho='Branch' AND MaCuaHang=@store) OR (@centralWarehouse IS NOT NULL AND LoaiKho='Central' AND MaKho=@centralWarehouse))) OR NOT EXISTS(SELECT 1 FROM dbo.SanPham WHERE MaSanPham=@product AND NULLIF(LTRIM(RTRIM(DonViTinh)),N'') IS NOT NULL)
          THROW 55105,N'Kho hoac don vi chua hop le.',1;
          UPDATE c SET NguongThap=@minimum,NguongCao=@maximum,DonViTinh=p.DonViTinh FROM dbo.CauHinhTonKho c JOIN dbo.SanPham p ON p.MaSanPham=c.MaSanPham WHERE c.MaKho=@warehouse AND c.MaSanPham=@product;
          IF @@ROWCOUNT=0 INSERT dbo.CauHinhTonKho(MaKho,MaSanPham,DonViTinh,NguongThap,NguongCao) SELECT @warehouse,@product,DonViTinh,@minimum,@maximum FROM dbo.SanPham WHERE MaSanPham=@product;`);
        await log(transaction, user, 'Threshold', productId, 'Update', { warehouseId, minimum, maximum });
      });
    },
  };
}

export const warehouseRepository = createWarehouseRepository();
