import sql from 'mssql';
import { getPool } from '../config/db.js';
import { automaticBranchAccessSql } from './branch-access.js';
import { newToken } from '../auth/security.js';
const failure = code => Object.assign(new Error(code), { code });
export function createAccountRepository(poolProvider = getPool) {
async function poolReady() {
  const pool = await poolProvider();
  const result = await pool.request().query(`SELECT DB_NAME() AS databaseName, CASE
    WHEN OBJECT_ID(N'dbo.AdminThuongTruc',N'U') IS NOT NULL THEN 1 ELSE 0 END AS ready`);
  if (result.recordset[0].databaseName !== 'QuanLyBanHangBI' && !/^SalesBI_(Customers|Warehouse)Test_\d+$/.test(result.recordset[0].databaseName)) throw failure('DB_TARGET_NOT_READY');
  if (!result.recordset[0].ready) throw failure('AUTH_SCHEMA_NOT_READY');
  return pool;
}
async function transaction(work) {
  const tx = new sql.Transaction(await poolReady());
  await tx.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
  try { const value = await work(tx); await tx.commit(); return value; }
  catch (error) {
    await tx.rollback().catch(() => {});
    if ([2601, 2627].includes(error.number)) throw failure('ACCOUNT_CONFLICT');
    throw error;
  }
}
const api = {
  async list() {
    return (await (await poolReady()).request().query(`
      SELECT t.MaTaiKhoan AS id,t.EmailDangNhap AS email,t.DangHoatDong AS active,
        t.EmailXacNhanLuc AS emailVerifiedAt,n.MaNhanVien AS employeeId,n.HoTen AS name,
        n.MaCuaHang AS storeId,COALESCE(c.TenCuaHang,wk.TenKho) AS storeName,
        CASE WHEN pc.MaKho IS NOT NULL THEN 'Central' WHEN n.MaCuaHang IS NOT NULL THEN 'Branch' ELSE NULL END AS location,
        v.KyHieuVaiTro AS role,
        CONVERT(BIT,CASE WHEN a.MaTaiKhoan IS NULL THEN 0 ELSE 1 END) AS permanentAdmin
      FROM dbo.TaiKhoan t JOIN dbo.NhanVien n ON n.MaNhanVien=t.MaNhanVien
      JOIN dbo.VaiTro v ON v.MaVaiTro=t.MaVaiTro LEFT JOIN dbo.CuaHang c ON c.MaCuaHang=n.MaCuaHang
      LEFT JOIN dbo.PhanCongKhoTong pc ON pc.MaTaiKhoan=t.MaTaiKhoan AND pc.DangHoatDong=1
      LEFT JOIN dbo.Kho wk ON wk.MaKho=pc.MaKho
      LEFT JOIN dbo.AdminThuongTruc a ON a.MaTaiKhoan=t.MaTaiKhoan ORDER BY t.MaTaiKhoan`)).recordset;
  },
  async stores(user = null) {
    const scope = user && user.role !== 'Admin' ? user.storeId ?? -1 : null;
    return (await (await poolReady()).request().input('scope', sql.Int, scope).query(`
      SELECT c.MaCuaHang AS id, c.KyHieuCuaHang AS code, c.TenCuaHang AS name, c.DiaChi AS address, c.DangHoatDong AS active,
        (SELECT COUNT(*) FROM dbo.NhanVien n WHERE n.MaCuaHang = c.MaCuaHang AND n.DangHoatDong = 1) AS employeeCount
      FROM dbo.CuaHang c
      WHERE c.DangHoatDong = 1 AND (@scope IS NULL OR c.MaCuaHang = @scope)
      ORDER BY c.TenCuaHang`)).recordset;
  },
  async createStore({ name, address }) {
    return transaction(async tx => {
      const result = await new sql.Request(tx).input('name', sql.NVarChar(150), name)
        .input('address', sql.NVarChar(255), address || null).input('code', sql.VarChar(20), `CH_${newToken().slice(0,16)}`)
        .query(`INSERT dbo.CuaHang(KyHieuCuaHang,TenCuaHang,DiaChi) OUTPUT INSERTED.MaCuaHang AS id VALUES(@code,@name,@address)`);
      const storeId = result.recordset[0].id;
      await new sql.Request(tx).input('id', sql.Int, storeId).query(`
        IF OBJECT_ID(N'dbo.usp_TaoKhoChiNhanh',N'P') IS NOT NULL EXEC dbo.usp_TaoKhoChiNhanh @MaCuaHang=@id;`);
      return storeId;
    });
  },
  async create({ employeeId, storeId, email, role, passwordHash }, actor = null) {
    return transaction(async tx => {
      const r = () => new sql.Request(tx);
      const isCentral = ['WarehouseManager', 'WarehouseStaff'].includes(role);
      const isLocalAdmin = actor?.localAdmin === true || !Number.isSafeInteger(actor?.id);
      const actorAccountId = isLocalAdmin ? null : actor.id;
      const duplicate = await r().input('email', sql.VarChar(254), email)
        .query('SELECT 1 FROM dbo.TaiKhoan WITH(UPDLOCK,HOLDLOCK) WHERE EmailDangNhap=@email');
      if (duplicate.recordset.length) throw failure('ACCOUNT_CONFLICT');
      let centralWarehouseId = null;
      if (isCentral) {
        if (storeId != null) throw failure('INVALID_STORE');
        const central = await r().query("SELECT TOP(1) MaKho AS id FROM dbo.Kho WITH(HOLDLOCK) WHERE LoaiKho='Central' AND DangHoatDong=1 ORDER BY MaKho");
        centralWarehouseId = central.recordset[0]?.id ?? null;
        if (!centralWarehouseId) throw failure('INVALID_STORE');
      } else if (storeId != null || role !== 'Admin') {
        const store = await r().input('store', sql.Int, storeId).query('SELECT 1 FROM dbo.CuaHang WITH(HOLDLOCK) WHERE MaCuaHang=@store AND DangHoatDong=1');
        if (!store.recordset.length) throw failure('INVALID_STORE');
      }
      const assigned = (await r().input('role', sql.VarChar(30), role)
        .query('SELECT MaVaiTro AS id FROM dbo.VaiTro WHERE KyHieuVaiTro=@role')).recordset[0];
      if (!assigned) throw failure('INVALID_ROLE');
      const person = (await r().input('employee', sql.Int, employeeId).query(`
        SELECT n.DangHoatDong AS active,t.MaTaiKhoan AS accountId
        FROM dbo.NhanVien n WITH(UPDLOCK,HOLDLOCK)
        LEFT JOIN dbo.TaiKhoan t WITH(UPDLOCK,HOLDLOCK) ON t.MaNhanVien=n.MaNhanVien
        WHERE n.MaNhanVien=@employee`)).recordset[0];
      if (!person?.active) throw failure('INVALID_EMPLOYEE');
      if (person.accountId != null) throw failure('ACCOUNT_CONFLICT');
      await r().input('employee', sql.Int, employeeId).input('store', sql.Int, storeId)
        .query('UPDATE dbo.NhanVien SET MaCuaHang=@store WHERE MaNhanVien=@employee');
      const result = await r().input('employee', sql.Int, employeeId).input('email', sql.VarChar(254), email)
        .input('password', sql.NVarChar(255), passwordHash).input('role', sql.Int, assigned.id)
        .input('username', sql.VarChar(80), `staff_${newToken().slice(0, 40)}`).query(`
          DECLARE @new TABLE(id INT);
          INSERT dbo.TaiKhoan(TenDangNhap,MatKhauBam,MaNhanVien,MaVaiTro,EmailDangNhap,DoAdminCap)
          OUTPUT INSERTED.MaTaiKhoan INTO @new VALUES(@username,@password,@employee,@role,@email,1);
          SELECT id FROM @new;`);
      const accountId = result.recordset[0].id;
      if (isCentral) {
        await r()
          .input('Target', sql.Int, accountId)
          .input('Warehouse', sql.Int, centralWarehouseId)
          .input('Account', sql.Int, actorAccountId)
          .input('Local', sql.Bit, isLocalAdmin)
          .execute('dbo.usp_PhanCongDiaDiemV2');
      } else {
        await r().input('account', sql.Int, accountId).query(automaticBranchAccessSql);
      }
      return accountId;
    });
  },
  async update(id, changes, actor = null) {
    return transaction(async tx => {
      const r = () => new sql.Request(tx);
      const isLocalAdmin = actor?.localAdmin === true || !Number.isSafeInteger(actor?.id);
      const actorAccountId = isLocalAdmin ? null : actor.id;
      const row = (await r().input('id', sql.Int, id).query(`
        SELECT t.MaTaiKhoan AS id,v.KyHieuVaiTro AS role,t.DangHoatDong AS active,n.MaCuaHang AS storeId,n.DangHoatDong AS employeeActive,
          CASE WHEN a.MaTaiKhoan IS NULL THEN 0 ELSE 1 END AS permanentAdmin
        FROM dbo.TaiKhoan t WITH(UPDLOCK,HOLDLOCK) JOIN dbo.VaiTro v ON v.MaVaiTro=t.MaVaiTro JOIN dbo.NhanVien n ON n.MaNhanVien=t.MaNhanVien
        LEFT JOIN dbo.AdminThuongTruc a ON a.MaTaiKhoan=t.MaTaiKhoan WHERE t.MaTaiKhoan=@id`)).recordset[0];
      if (!row) throw failure('ACCOUNT_NOT_FOUND');
      if (row.permanentAdmin || row.role === 'Admin') throw failure('PERMANENT_ADMIN');
      if (changes.active && !row.employeeActive) throw failure('INVALID_EMPLOYEE');
      if (changes.role === 'Admin' && (!(changes.active ?? row.active) || !row.employeeActive)) throw failure('ADMIN_NOT_READY');
      const nextRole = changes.role ?? row.role;
      const nextActive = changes.active ?? row.active;
      const isCentral = ['WarehouseManager', 'WarehouseStaff'].includes(nextRole);
      const wasCentral = ['WarehouseManager', 'WarehouseStaff'].includes(row.role);
      if (isCentral && changes.storeId !== undefined && changes.storeId !== null) throw failure('INVALID_STORE');
      if (nextRole !== 'Admin' && wasCentral !== isCentral) {
        if (!row.employeeActive || (!row.active && !nextActive)) throw failure('INVALID_EMPLOYEE');
        const activeTasks = await r().input('id', sql.Int, id).query(
          "IF OBJECT_ID('dbo.QuyTrinhCapHang','U') IS NOT NULL SELECT 1 AS busy FROM dbo.QuyTrinhCapHang WHERE MaTaiKhoanKhoXuLy=@id AND TrangThai NOT IN('Completed','Rejected','Cancelled');");
        if (activeTasks.recordset.length) throw failure('ACCOUNT_CONFLICT');
      }
      let nextStoreId = changes.storeId === undefined ? row.storeId : changes.storeId;
      let targetWarehouseId = null;
      if (isCentral) {
        nextStoreId = null;
        const central = await r().query("SELECT TOP(1) MaKho AS id FROM dbo.Kho WITH(HOLDLOCK) WHERE LoaiKho='Central' AND DangHoatDong=1 ORDER BY MaKho");
        targetWarehouseId = central.recordset[0]?.id ?? null;
        if (!targetWarehouseId) throw failure('INVALID_STORE');
      } else if (nextRole !== 'Admin') {
        if (!Number.isSafeInteger(nextStoreId) || nextStoreId < 1) throw failure('INVALID_STORE');
        const store = await r().input('store', sql.Int, nextStoreId).query(`
          SELECT c.MaCuaHang AS storeId, k.MaKho AS warehouseId
          FROM dbo.CuaHang c WITH(HOLDLOCK)
          LEFT JOIN dbo.Kho k ON k.MaCuaHang=c.MaCuaHang AND k.LoaiKho='Branch' AND k.DangHoatDong=1
          WHERE c.MaCuaHang=@store AND c.DangHoatDong=1`);
        if (!store.recordset.length) throw failure('INVALID_STORE');
        targetWarehouseId = store.recordset[0].warehouseId ?? null;
      }
      let roleId = null;
      if (changes.role) {
        const role = (await r().input('role', sql.VarChar(30), changes.role)
          .query('SELECT MaVaiTro AS id FROM dbo.VaiTro WHERE KyHieuVaiTro=@role')).recordset[0];
        if (!role) throw failure('INVALID_ROLE');
        roleId = role.id;
      }
      // If location changes across Central <-> Branch via usp_PhanCongDiaDiemV2, ensure account is active during assignment, then apply final active flag.
      const needsGatewayAssign = nextRole !== 'Admin' && (wasCentral !== isCentral || (isCentral && nextActive));
      await r().input('id', sql.Int, id).input('role', sql.Int, roleId)
        .input('active', sql.Bit, needsGatewayAssign ? true : (changes.active ?? null)).query(`
        UPDATE dbo.TaiKhoan SET MaVaiTro=COALESCE(@role,MaVaiTro),DangHoatDong=COALESCE(@active,DangHoatDong) WHERE MaTaiKhoan=@id;
        DELETE FROM dbo.PhienDangNhap WHERE MaTaiKhoan=@id;
        UPDATE dbo.TokenEmail SET DaSuDungLuc=SYSUTCDATETIME() WHERE MaTaiKhoan=@id AND DaSuDungLuc IS NULL;`);
      if (needsGatewayAssign && targetWarehouseId) {
        await r()
          .input('Target', sql.Int, id)
          .input('Warehouse', sql.Int, targetWarehouseId)
          .input('Account', sql.Int, actorAccountId)
          .input('Local', sql.Bit, isLocalAdmin)
          .execute('dbo.usp_PhanCongDiaDiemV2');
        if (changes.active === false) {
          await r().input('id', sql.Int, id).query('UPDATE dbo.TaiKhoan SET DangHoatDong=0 WHERE MaTaiKhoan=@id;');
        }
      } else if (!isCentral) {
        if (changes.storeId !== undefined) {
          await r().input('id', sql.Int, id).input('store', sql.Int, nextStoreId).query(`UPDATE n SET MaCuaHang=@store
            FROM dbo.NhanVien n JOIN dbo.TaiKhoan t ON t.MaNhanVien=n.MaNhanVien WHERE t.MaTaiKhoan=@id`);
        }
        await r().input('account', sql.Int, id).query('DELETE dbo.QuyenKho WHERE MaTaiKhoan=@account;');
        await r().input('account', sql.Int, id).query(automaticBranchAccessSql);
      }
    });
  },
};
return api;
}
export const accountRepository = createAccountRepository();
