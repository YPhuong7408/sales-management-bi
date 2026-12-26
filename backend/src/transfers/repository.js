import sql from 'mssql';
import { setTimeout as delay } from 'node:timers/promises';
import { getPool } from '../config/db.js';
import { transferError } from './domain.js';

const centralPermission = `EXISTS(SELECT 1 FROM dbo.QuyenKho q JOIN dbo.Kho c ON c.MaKho=q.MaKho
  WHERE c.LoaiKho='Central' AND q.MaTaiKhoan=@account AND q.HanhDong='Transfer')`;
const branchPermission = `EXISTS(SELECT 1 FROM dbo.QuyenKho q WHERE q.MaKho=k.MaKho AND q.MaTaiKhoan=@account AND k.MaCuaHang=@store AND q.HanhDong IN('Read','Receive'))`;
const visible = `(@admin=1 OR k.MaCuaHang=@store OR ${branchPermission} OR ${centralPermission})`;
const versionSql = field => `LOWER(CONVERT(VARCHAR(16),CONVERT(VARBINARY(8),${field}),2))`;
const requestHead = `h.MaYeuCau AS id,h.SoYeuCau AS code,h.MaKhoDich AS warehouseId,k.TenKho AS warehouseName,k.MaCuaHang AS storeId,
 h.MaNhanVien AS employeeId,n.HoTen AS employeeName,h.GhiChu AS note,h.TrangThai AS status,h.NgayTao AS createdAt,${versionSql('h.PhienBan')} AS version`;
const transferHead = `h.MaPhieuChuyen AS id,h.SoPhieuChuyen AS code,h.MaYeuCau AS requestId,y.SoYeuCau AS requestCode,
 h.MaKhoNguon AS sourceId,s.TenKho AS sourceName,h.MaKhoDich AS warehouseId,k.TenKho AS warehouseName,
 h.MaNhanVien AS employeeId,n.HoTen AS employeeName,h.TrangThai AS status,h.NgayTao AS createdAt,h.NgayGiao AS dispatchedAt,h.NgayNhan AS receivedAt,
 CONVERT(VARCHAR(40),COALESCE((SELECT SUM(CONVERT(DECIMAL(18,2),b.SoLuong)*d.DonGiaNhap) FROM dbo.PhanBoLoChuyen b JOIN dbo.LoHang l ON l.MaLo=b.MaLo JOIN dbo.ChiTietPhieuNhap d ON d.MaChiTietPhieuNhap=l.MaChiTietPhieuNhap WHERE b.MaPhieuChuyen=h.MaPhieuChuyen),0)) AS totalValue,
 ${versionSql('h.PhienBan')} AS version`;
const requestJoins = `JOIN dbo.Kho k ON k.MaKho=h.MaKhoDich JOIN dbo.NhanVien n ON n.MaNhanVien=h.MaNhanVien`;
const transferJoins = `${requestJoins} JOIN dbo.Kho s ON s.MaKho=h.MaKhoNguon JOIN dbo.YeuCauCapHang y ON y.MaYeuCau=h.MaYeuCau`;

export function createTransferRepository(poolProvider = getPool) {
  async function pool() {
    const connection = await poolProvider();
    const target = (await connection.request().query(`SELECT DB_NAME() AS name,
      CASE WHEN OBJECT_ID('dbo.usp_ThaoTacPhieuChuyenKho','P') IS NOT NULL THEN 1 ELSE 0 END AS ready`)).recordset[0];
    if (target.name !== 'QuanLyBanHangBI' && !/^SalesBI_WarehouseTest_\d+$/.test(target.name)) throw transferError('TRANSFER_TARGET');
    if (!target.ready) throw transferError('TRANSFER_NOT_READY');
    return connection;
  }
  function scoped(request, user) {
    return request.input('admin', sql.Bit, user.role === 'Admin').input('manager', sql.Bit, user.role === 'StoreManager')
      .input('store', sql.Int, user.storeId ?? null).input('account', sql.Int, user.id ?? null);
  }
  function actor(request, user, employeeId) {
    const employee = user.role === 'Admin' ? employeeId : user.employeeId;
    if (!Number.isSafeInteger(employee) || employee < 1) throw transferError('TRANSFER_EMPLOYEE');
    if (user.role !== 'Admin' && employeeId != null && employeeId !== employee) throw transferError('TRANSFER_FORBIDDEN');
    return request.input('MaNhanVien', sql.Int, employee).input('MaTaiKhoan', sql.Int, user.id ?? null)
      .input('AdminCucBo', sql.Bit, user.role === 'Admin' && user.localAdmin === true);
  }
  async function execute(procedure, build) {
    for (let attempt = 0; ; attempt++) {
      try {
        const request = new sql.Request(await pool(), { requestTimeout: 30000 });
        return await build(request).execute(procedure);
      }
      catch (error) {
        if (![1205, 55109].includes(error.number) || attempt >= 2) throw error;
        await delay(50 * (attempt + 1));
      }
    }
  }
  async function capabilities(user, warehouseId) {
    const result = await scoped((await pool()).request(), user).input('warehouse', sql.Int, warehouseId).query(`SELECT
      CONVERT(BIT,CASE WHEN @admin=1 OR ${centralPermission} THEN 1 ELSE 0 END) AS canManage,
      CONVERT(BIT,CASE WHEN @admin=1 OR (@manager=1 AND k.MaCuaHang=@store) OR EXISTS(SELECT 1 FROM dbo.QuyenKho q WHERE q.MaKho=k.MaKho AND q.MaTaiKhoan=@account AND k.MaCuaHang=@store AND q.HanhDong='Receive') THEN 1 ELSE 0 END) AS canReceive
      FROM dbo.Kho k WHERE k.MaKho=@warehouse`);
    return result.recordset[0];
  }
  async function history(user, kind, id, warehouseId) {
    return (await scoped((await pool()).request(), user).input('kind', sql.VarChar(30), kind).input('id', sql.Int, id)
      .input('warehouse', sql.Int, warehouseId).query(`SELECT a.MaNhatKy AS id,a.HanhDong AS action,a.ThoiDiem AS at,a.LoaiTacNhan AS actorType,n.HoTen AS employeeName,a.DuLieu AS note
        FROM dbo.NhatKyKho a LEFT JOIN dbo.NhanVien n ON n.MaNhanVien=a.MaNhanVien JOIN dbo.Kho k ON k.MaKho=@warehouse
        WHERE a.LoaiDoiTuong=@kind AND a.MaDoiTuong=@id AND ${visible} ORDER BY a.MaNhatKy`)).recordset;
  }
  async function getRequest(user, id) {
    const result = await scoped((await pool()).request(), user).input('id', sql.Int, id).query(`SELECT ${requestHead},c.MaPhieuChuyen AS transferId,c.SoPhieuChuyen AS transferCode
      FROM dbo.YeuCauCapHang h ${requestJoins} LEFT JOIN dbo.PhieuChuyenKho c ON c.MaYeuCau=h.MaYeuCau WHERE h.MaYeuCau=@id AND ${visible};
      SELECT d.MaDongYeuCau AS id,d.MaSanPham AS productId,p.MaHangHoa AS sku,p.TenSanPham AS name,d.DonViTinh AS unit,d.SoLuong AS quantity,nh.TenNhomSanPham AS category
      FROM dbo.ChiTietYeuCauCapHang d JOIN dbo.YeuCauCapHang h ON h.MaYeuCau=d.MaYeuCau JOIN dbo.Kho k ON k.MaKho=h.MaKhoDich JOIN dbo.SanPham p ON p.MaSanPham=d.MaSanPham LEFT JOIN dbo.NhomSanPham nh ON nh.MaNhomSanPham=p.MaNhomSanPham
      WHERE d.MaYeuCau=@id AND ${visible} ORDER BY d.MaSanPham`);
    if (!result.recordsets[0].length) throw transferError('TRANSFER_NOT_FOUND');
    const row = result.recordsets[0][0];
    const access = await capabilities(user, row.warehouseId);
    const canEdit = user.role === 'Admin' || (user.storeId === row.storeId && (user.role === 'StoreManager' || user.employeeId === row.employeeId));
    return { ...row, ...access, canEdit,
      items: result.recordsets[1], history: await history(user, 'StockRequest', id, row.warehouseId) };
  }
  async function getTransfer(user, id) {
    const result = await scoped((await pool()).request(), user).input('id', sql.Int, id).query(`SELECT ${transferHead}
      FROM dbo.PhieuChuyenKho h ${transferJoins} WHERE h.MaPhieuChuyen=@id AND ${visible};
      SELECT b.MaLo AS lotId,b.MaSanPham AS productId,p.MaHangHoa AS sku,p.TenSanPham AS name,d.DonViTinhSnapshot AS unit,l.MaLoQuanLy AS lotCode,
      b.SoLuong AS quantity,CONVERT(VARCHAR(10),d.HanSuDung,23) AS expiry,nh.SoPhieuNhap AS sourceDocument,
      CONVERT(VARCHAR(40),d.DonGiaNhap) AS unitCost,CONVERT(VARCHAR(40),CONVERT(DECIMAL(18,2),b.SoLuong)*d.DonGiaNhap) AS lineTotal
      FROM dbo.PhanBoLoChuyen b JOIN dbo.PhieuChuyenKho h ON h.MaPhieuChuyen=b.MaPhieuChuyen JOIN dbo.Kho k ON k.MaKho=h.MaKhoDich
      JOIN dbo.SanPham p ON p.MaSanPham=b.MaSanPham JOIN dbo.LoHang l ON l.MaLo=b.MaLo JOIN dbo.ChiTietPhieuNhap d ON d.MaChiTietPhieuNhap=l.MaChiTietPhieuNhap
      JOIN dbo.PhieuNhapHang nh ON nh.MaPhieuNhap=d.MaPhieuNhap WHERE b.MaPhieuChuyen=@id AND ${visible} ORDER BY b.MaSanPham,d.HanSuDung,b.MaLo;
      SELECT i.MaSuCo AS id,i.MoTa AS reason,i.DuLieuKiemNhan AS actualJson,i.BangChung AS evidence,i.DaXuLy AS resolved,i.KetQuaXuLy AS resolution,i.BangChungXuLy AS resolutionEvidence,i.NgayTao AS createdAt,i.NgayXuLy AS resolvedAt
      FROM dbo.SuCoNhanHang i JOIN dbo.PhieuChuyenKho h ON h.MaPhieuChuyen=i.MaPhieuChuyen JOIN dbo.Kho k ON k.MaKho=h.MaKhoDich WHERE i.MaPhieuChuyen=@id AND ${visible} ORDER BY i.MaSuCo;`);
    if (!result.recordsets[0].length) throw transferError('TRANSFER_NOT_FOUND');
    const row = result.recordsets[0][0];
    const request = await getRequest(user, row.requestId);
    return { ...row, ...await capabilities(user, row.warehouseId), items: request.items, allocations: result.recordsets[1],
      incidents: result.recordsets[2].map(item => { const { actualJson, ...rest } = item; return { ...rest, actual: JSON.parse(actualJson) }; }),
      history: await history(user, 'Transfer', id, row.warehouseId) };
  }
  return {
    getRequest, getTransfer,
    async options(user) {
      const result = await scoped((await pool()).request(), user).query(`SELECT k.MaKho AS id,k.TenKho AS name,k.LoaiKho AS type,k.MaCuaHang AS storeId,
        CONVERT(BIT,CASE WHEN @admin=1 OR k.MaCuaHang=@store THEN 1 ELSE 0 END) AS canRequest,
        CONVERT(BIT,CASE WHEN @admin=1 OR ${centralPermission} THEN 1 ELSE 0 END) AS canManage
        FROM dbo.Kho k WHERE k.DangHoatDong=1 AND ${visible} ORDER BY k.MaKho;
        SELECT n.MaNhanVien AS id,n.HoTen AS name,n.MaCuaHang AS storeId FROM dbo.NhanVien n WHERE @admin=1 AND n.DangHoatDong=1 ORDER BY n.HoTen`);
      return { warehouses: result.recordsets[0], employees: result.recordsets[1] };
    },
    async list(user, kind, filters) {
      const isRequest = kind === 'requests';
      const from = isRequest ? `dbo.YeuCauCapHang h ${requestJoins}` : `dbo.PhieuChuyenKho h ${transferJoins}`;
      const code = isRequest ? 'h.SoYeuCau' : 'h.SoPhieuChuyen';
      const id = isRequest ? 'h.MaYeuCau' : 'h.MaPhieuChuyen';
      const where = `FROM ${from} WHERE ${visible} AND (@warehouse IS NULL OR h.MaKhoDich=@warehouse)
        AND (@status='' OR h.TrangThai=@status) AND (@from IS NULL OR h.NgayTao>=@from) AND (@to IS NULL OR h.NgayTao<@to)
        AND (${code} LIKE '%'+@search+'%' OR k.TenKho LIKE N'%'+@search+'%')`;
      const result = await scoped((await pool()).request(), user).input('warehouse', sql.Int, filters.warehouseId).input('status', sql.VarChar(15), filters.status)
        .input('search', sql.NVarChar(160), filters.search).input('from', sql.DateTime2, filters.start ?? null).input('to', sql.DateTime2, filters.end ?? null)
        .input('offset', sql.Int, (filters.page - 1) * filters.pageSize).input('limit', sql.Int, filters.pageSize)
        .query(`SELECT COUNT(*) AS total ${where}; SELECT ${isRequest ? requestHead : transferHead} ${where} ORDER BY ${id} DESC OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`);
      return { data: result.recordsets[1], total: result.recordsets[0][0].total, page: filters.page, pageSize: filters.pageSize };
    },
    async saveRequest(user, data, id = null) {
      if (id !== null && !(await getRequest(user, id)).canEdit) throw transferError('TRANSFER_FORBIDDEN');
      const result = await execute('dbo.usp_LuuYeuCauCapHang', request => actor(request, user, data.employeeId)
        .input('MaKhoDich', sql.Int, data.warehouseId).input('DuLieu', sql.NVarChar(sql.MAX), JSON.stringify(data.items)).input('GhiChu', sql.NVarChar(500), data.note)
        .input('Khoa', sql.VarChar(24), data.clientToken).input('MaYeuCau', sql.Int, id).input('PhienBan', sql.VarBinary(8), data.version));
      return result.recordset[0].id;
    },
    async requestAction(user, id, action, data) {
      const row = await getRequest(user, id);
      if (action !== 'Reject' && !row.canEdit) throw transferError('TRANSFER_FORBIDDEN');
      await execute('dbo.usp_ThaoTacYeuCauCapHang', request => actor(request, user, data.employeeId).input('MaYeuCau', sql.Int, id)
        .input('HanhDong', sql.VarChar(20), action).input('PhienBan', sql.VarBinary(8), data.version).input('Khoa', sql.VarChar(24), data.clientToken).input('LyDo', sql.NVarChar(1000), data.reason));
    },
    async createTransfer(user, requestId, data) {
      await getRequest(user, requestId);
      const result = await execute('dbo.usp_TaoPhieuChuyenKho', request => actor(request, user, data.employeeId).input('MaYeuCau', sql.Int, requestId)
        .input('PhienBan', sql.VarBinary(8), data.version).input('Khoa', sql.VarChar(24), data.clientToken));
      return result.recordset[0].id;
    },
    async transferAction(user, id, action, data) {
      await getTransfer(user, id);
      await execute('dbo.usp_ThaoTacPhieuChuyenKho', request => actor(request, user, data.employeeId).input('MaPhieuChuyen', sql.Int, id)
        .input('HanhDong', sql.VarChar(20), action).input('PhienBan', sql.VarBinary(8), data.version).input('Khoa', sql.VarChar(24), data.clientToken)
        .input('DuLieu', sql.NVarChar(sql.MAX), JSON.stringify(data.items)).input('LyDo', sql.NVarChar(1000), data.reason).input('BangChung', sql.NVarChar(1000), data.evidence));
    },
  };
}

export const transferRepository = createTransferRepository();
