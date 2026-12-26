import sql from 'mssql';
import { getPool } from '../config/db.js';

const fail = code => Object.assign(new Error(code), { code });
const ver = field => `LOWER(CONVERT(VARCHAR(16),CONVERT(VARBINARY(8),${field}),2))`;

export function createPurchaseRepository(provider = getPool) {
  async function pool() {
    const p = await provider();
    const row = (await p.request().query(`SELECT DB_NAME() AS name,
      CASE WHEN OBJECT_ID('dbo.usp_LuuPhieuNhapKhoTong','P') IS NOT NULL AND OBJECT_ID('dbo.usp_XacNhanPhieuNhapV2','P') IS NOT NULL
        AND COL_LENGTH('dbo.PhieuNhapHang','MaTaiKhoanXacNhan') IS NOT NULL AND COL_LENGTH('dbo.PhieuNhapHang','MaNhanVienXacNhan') IS NOT NULL THEN 1 ELSE 0 END AS ready`)).recordset[0];
    if (row.name !== 'QuanLyBanHangBI' && !/^SalesBI_(WarehouseTest|HistoryDemo)_\d+$/.test(row.name)) throw fail('PURCHASE_TARGET');
    if (!row.ready) throw fail('PURCHASE_NOT_READY');
    return p;
  }
  async function scopedUser(user) {
    if (user.role === 'Admin' && user.localAdmin) return { ...user, warehouseId: null, employeeId: null };
    const id = Number.isSafeInteger(user.id) ? user.id : null;
    if (!id) throw fail('PURCHASE_FORBIDDEN');
    const row = (await (await pool()).request().input('account', sql.Int, id).query(`
      SELECT a.MaTaiKhoan AS accountId,n.MaNhanVien AS employeeId,v.KyHieuVaiTro AS role,
        COALESCE(pc.MaKho,k.MaKho) AS warehouseId,
        CASE WHEN pc.MaKho IS NULL THEN 'Branch' ELSE 'Central' END AS location
      FROM dbo.TaiKhoan a JOIN dbo.NhanVien n ON n.MaNhanVien=a.MaNhanVien JOIN dbo.VaiTro v ON v.MaVaiTro=a.MaVaiTro
      LEFT JOIN dbo.PhanCongKhoTong pc ON pc.MaTaiKhoan=a.MaTaiKhoan AND pc.DangHoatDong=1
      LEFT JOIN dbo.Kho k ON k.MaCuaHang=n.MaCuaHang AND k.DangHoatDong=1
      WHERE a.MaTaiKhoan=@account AND a.DangHoatDong=1 AND n.DangHoatDong=1`)).recordset[0];
    if (!row || (row.role !== 'Admin' && (!['WarehouseManager', 'WarehouseStaff'].includes(row.role) || row.location !== 'Central'))) throw fail('PURCHASE_FORBIDDEN');
    return row;
  }
  async function assertPermission(user, warehouseId) {
    const actor = await scopedUser(user);
    if (actor.role !== 'Admin' && actor.warehouseId !== warehouseId) throw fail('PURCHASE_FORBIDDEN');
    const request = (await pool()).request().input('warehouse', sql.Int, warehouseId)
      .input('account', sql.Int, actor.accountId ?? null).input('admin', sql.Bit, actor.role === 'Admin' && user.localAdmin === true);
    const ok = (await request.query(`SELECT CONVERT(BIT,CASE WHEN EXISTS(SELECT 1 FROM dbo.Kho k WHERE k.MaKho=@warehouse AND k.LoaiKho='Central' AND k.DangHoatDong=1 AND (@admin=1 OR EXISTS(SELECT 1 FROM dbo.TaiKhoan a JOIN dbo.VaiTro v ON v.MaVaiTro=a.MaVaiTro WHERE a.MaTaiKhoan=@account AND a.DangHoatDong=1 AND (v.KyHieuVaiTro='Admin' OR (v.KyHieuVaiTro IN('WarehouseManager','WarehouseStaff') AND (EXISTS(SELECT 1 FROM dbo.PhanCongKhoTong pc WHERE pc.MaKho=k.MaKho AND pc.MaTaiKhoan=@account AND pc.DangHoatDong=1) OR EXISTS(SELECT 1 FROM dbo.QuyenKho q WHERE q.MaKho=k.MaKho AND q.MaTaiKhoan=@account AND q.HanhDong='Purchase'))))))) THEN 1 ELSE 0 END) AS allowed`)).recordset[0]?.allowed;
    if (!ok) throw fail('PURCHASE_FORBIDDEN');
    return actor;
  }
  async function receipt(user, id) {
    const actor = await scopedUser(user);
    const p = await pool();
    const head = (await p.request().input('id', sql.Int, id).input('admin', sql.Bit, actor.role === 'Admin')
      .input('warehouse', sql.Int, actor.warehouseId ?? null).query(`SELECT h.MaPhieuNhap AS id,h.SoPhieuNhap AS code,h.MaKho AS warehouseId,k.TenKho AS warehouseName,
        h.MaNhanVien AS employeeId,n.HoTen AS employeeName,h.MaTaiKhoan AS creatorAccountId,h.MaTaiKhoanXacNhan AS confirmerAccountId,h.MaNhanVienXacNhan AS confirmerEmployeeId,
        cn.HoTen AS confirmerName,h.TrangThai AS status,h.NgayTao AS createdAt,h.NgayXacNhan AS confirmedAt,h.TongTien AS total,${ver('h.PhienBan')} AS version
        FROM dbo.PhieuNhapHang h JOIN dbo.Kho k ON k.MaKho=h.MaKho JOIN dbo.NhanVien n ON n.MaNhanVien=h.MaNhanVien
        LEFT JOIN dbo.NhanVien cn ON cn.MaNhanVien=h.MaNhanVienXacNhan
        WHERE h.MaPhieuNhap=@id AND h.MaCuaHang IS NULL AND (@admin=1 OR h.MaKho=@warehouse)`)).recordset[0];
    if (!head) throw fail('PURCHASE_NOT_FOUND');
    const items = (await p.request().input('id', sql.Int, id).query(`SELECT d.MaChiTietPhieuNhap AS id,d.MaSanPham AS productId,p.MaHangHoa AS sku,p.TenSanPham AS name,
      d.SoLuong AS quantity,d.DonGiaNhap AS cost,d.ThanhTien AS total,d.DonViTinhSnapshot AS unit,d.NgaySanXuat AS manufacturedAt,d.HanSuDung AS expiry
      FROM dbo.ChiTietPhieuNhap d JOIN dbo.SanPham p ON p.MaSanPham=d.MaSanPham WHERE d.MaPhieuNhap=@id ORDER BY d.MaChiTietPhieuNhap`)).recordset;
    return { ...head, items };
  }
  return {
    async ready() { await pool(); return true; },
    async options(user) {
      const actor = await scopedUser(user), p = await pool();
      if (actor.role !== 'Admin') await assertPermission(user, actor.warehouseId);
      const result = await p.request().input('admin', sql.Bit, actor.role === 'Admin').input('warehouse', sql.Int, actor.warehouseId ?? null)
        .input('employee', sql.Int, actor.employeeId ?? null).query(`
        SELECT MaKho AS id,TenKho AS name FROM dbo.Kho WHERE DangHoatDong=1 AND LoaiKho='Central' AND (@admin=1 OR MaKho=@warehouse);
        SELECT n.MaNhanVien AS id,n.HoTen AS name FROM dbo.NhanVien n WHERE n.DangHoatDong=1 AND n.MaCuaHang IS NULL AND (@admin=1 OR n.MaNhanVien=@employee);
        SELECT p.MaSanPham AS id,p.MaHangHoa AS sku,p.TenSanPham AS name,p.DonViTinh AS unit,p.GiaBan AS salePrice,p.MaNhomSanPham AS categoryId,g.TenNhomSanPham AS category
          FROM dbo.SanPham p LEFT JOIN dbo.NhomSanPham g ON g.MaNhomSanPham=p.MaNhomSanPham WHERE p.DangHoatDong=1 AND NULLIF(LTRIM(RTRIM(p.DonViTinh)),N'') IS NOT NULL ORDER BY p.TenSanPham`);
      return { warehouses: result.recordsets[0], employees: result.recordsets[1], products: result.recordsets[2] };
    },
    async list(user) {
      const actor = await scopedUser(user), p = await pool();
      if (actor.role !== 'Admin') await assertPermission(user, actor.warehouseId);
      const rows = (await p.request().input('admin', sql.Bit, actor.role === 'Admin').input('warehouse', sql.Int, actor.warehouseId ?? null)
        .query(`SELECT TOP(100) h.MaPhieuNhap AS id,h.SoPhieuNhap AS code,k.TenKho AS warehouseName,n.HoTen AS employeeName,cn.HoTen AS confirmerName,h.TrangThai AS status,
          h.NgayTao AS createdAt,h.NgayXacNhan AS confirmedAt,h.TongTien AS total,${ver('h.PhienBan')} AS version,
          (SELECT COUNT(*) FROM dbo.ChiTietPhieuNhap d WHERE d.MaPhieuNhap=h.MaPhieuNhap) AS lineCount
          FROM dbo.PhieuNhapHang h JOIN dbo.Kho k ON k.MaKho=h.MaKho JOIN dbo.NhanVien n ON n.MaNhanVien=h.MaNhanVien
          LEFT JOIN dbo.NhanVien cn ON cn.MaNhanVien=h.MaNhanVienXacNhan
          WHERE h.MaCuaHang IS NULL AND k.LoaiKho='Central' AND (@admin=1 OR h.MaKho=@warehouse) ORDER BY h.MaPhieuNhap DESC`)).recordset;
      return { data: rows };
    },
    async get(user, id) { await assertPermission(user, (await receipt(user, id)).warehouseId); return receipt(user, id); },
    async save(user, data) {
      const actor = await assertPermission(user, data.warehouseId);
      const employeeId = actor.role === 'Admin' ? data.employeeId : actor.employeeId;
      if (!Number.isSafeInteger(employeeId) || employeeId < 1 || (actor.role !== 'Admin' && actor.employeeId !== employeeId)) throw fail('PURCHASE_EMPLOYEE');
      const req = (await pool()).request().input('MaKho', sql.Int, data.warehouseId).input('MaNhanVien', sql.Int, employeeId)
        .input('MaTaiKhoan', sql.Int, actor.accountId ?? null).input('AdminCucBo', sql.Bit, actor.role === 'Admin' && user.localAdmin === true)
        .input('DuLieu', sql.NVarChar(sql.MAX), JSON.stringify(data.items)).input('KhoaTao', sql.VarChar(24), data.key)
        .input('MaPhieuNhap', sql.Int, null).input('PhienBan', sql.VarBinary(8), null);
      const id = (await req.execute('dbo.usp_LuuPhieuNhapKhoTong')).recordset[0].id;
      return receipt(user, id);
    },
    async confirm(user, id, version, key, cancel = false) {
      const document = await receipt(user, id);
      const actor = await assertPermission(user, document.warehouseId);
      if (actor.role !== 'WarehouseManager' && actor.role !== 'Admin') throw fail('PURCHASE_APPROVAL_FORBIDDEN');
      if (!cancel && ((actor.accountId && actor.accountId === document.creatorAccountId) || (actor.employeeId && actor.employeeId === document.employeeId))) throw fail('PURCHASE_SELF_APPROVAL');
      await (await pool()).request().input('MaPhieuNhap', sql.Int, id).input('MaTaiKhoan', sql.Int, actor.accountId ?? null)
        .input('AdminCucBo', sql.Bit, actor.role === 'Admin' && user.localAdmin === true).input('PhienBan', sql.VarBinary(8), Buffer.from(version, 'hex'))
        .input('KhoaThaoTac', sql.VarChar(24), key).input('Huy', sql.Bit, cancel).execute('dbo.usp_XacNhanPhieuNhapV2');
      return receipt(user, id);
    },
  };
}
export const purchaseRepository = createPurchaseRepository();
