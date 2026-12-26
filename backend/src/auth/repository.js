import sql from 'mssql';
import { getPool } from '../config/db.js';
import { sessionMinutes } from './security.js';
const baseSelection = `SELECT t.MaTaiKhoan AS id, t.TenDangNhap AS username,
 t.MatKhauBam AS passwordHash, t.DangHoatDong AS active,
 t.EmailDangNhap AS email, t.EmailXacNhanLuc AS emailVerifiedAt,
 t.DoAdminCap AS adminProvisioned,
 n.MaNhanVien AS employeeId, n.HoTen AS name, n.MaCuaHang AS storeId,
 n.DangHoatDong AS employeeActive, c.DangHoatDong AS storeActive,
 v.KyHieuVaiTro AS role
 FROM dbo.TaiKhoan t JOIN dbo.NhanVien n ON n.MaNhanVien=t.MaNhanVien
 JOIN dbo.VaiTro v ON v.MaVaiTro=t.MaVaiTro
 LEFT JOIN dbo.CuaHang c ON c.MaCuaHang=n.MaCuaHang`;
async function selection() {
 const p=await getPool();
 const ready=(await p.request().query("SELECT CASE WHEN OBJECT_ID('dbo.usp_PhanCongDiaDiemV2') IS NULL THEN 0 ELSE 1 END AS ready")).recordset[0].ready;
 if(!ready)return baseSelection;
 return baseSelection.replace('v.KyHieuVaiTro AS role', "v.KyHieuVaiTro AS role,CASE WHEN pc.MaKho IS NOT NULL THEN 'Central' ELSE 'Branch' END AS location,COALESCE(pc.MaKho,bk.MaKho) AS warehouseId,wk.DangHoatDong AS warehouseActive")+
 " LEFT JOIN dbo.PhanCongKhoTong pc ON pc.MaTaiKhoan=t.MaTaiKhoan AND pc.DangHoatDong=1 LEFT JOIN dbo.Kho wk ON wk.MaKho=pc.MaKho LEFT JOIN dbo.Kho bk ON bk.MaCuaHang=n.MaCuaHang AND bk.LoaiKho='Branch'";
}
async function request() {
  const pool = await getPool();
  const result = await pool.request().query(`SELECT CASE WHEN DB_NAME()=N'QuanLyBanHangBI'
    AND OBJECT_ID(N'dbo.PhienDangNhap', N'U') IS NOT NULL
    AND OBJECT_ID(N'dbo.GioiHanDangNhap', N'U') IS NOT NULL
    AND OBJECT_ID(N'dbo.TokenEmail', N'U') IS NOT NULL
    AND OBJECT_ID(N'dbo.AdminThuongTruc', N'U') IS NOT NULL THEN 1 ELSE 0 END AS ready`);
  if (!result.recordset[0].ready) throw new Error('AUTH_SCHEMA_NOT_READY');
  if (process.env.NODE_ENV === 'production' || process.env.LOCAL_ADMIN_ACCESS === 'false') {
    const root = await pool.request().query('SELECT 1 FROM dbo.AdminThuongTruc WHERE Khoa=1');
    if (!root.recordset.length) throw new Error('ADMIN_NOT_PROVISIONED');
  }
  return pool.request();
}
export const authRepository = {
  async findUser(username) {
    return (await (await request()).input('username', sql.VarChar(80), username)
      .query(`${await selection()} WHERE t.TenDangNhap=@username`)).recordset[0];
  },
  async findUserByEmail(email) {
    return (await (await request()).input('email', sql.VarChar(254), email)
      .query(`${await selection()} WHERE t.EmailDangNhap=@email`)).recordset[0];
  },
  async consumeAttempt(key) {
    // Serialized per-key counter; shared across backend processes. Limits all attempts.
    const result = await (await request()).input('key', sql.Char(64), key).query(`
      SET XACT_ABORT ON;
      BEGIN TRY
        BEGIN TRANSACTION;
        DECLARE @count INT, @until DATETIME2(0);
        SELECT @count=SoLan, @until=HetHanLuc FROM dbo.GioiHanDangNhap WITH (UPDLOCK,HOLDLOCK) WHERE KhoaBam=@key;
        IF @count IS NULL
          INSERT dbo.GioiHanDangNhap(KhoaBam,SoLan,HetHanLuc) VALUES(@key,1,DATEADD(MINUTE,15,SYSUTCDATETIME()));
        ELSE IF @until <= SYSUTCDATETIME()
          UPDATE dbo.GioiHanDangNhap SET SoLan=1,HetHanLuc=DATEADD(MINUTE,15,SYSUTCDATETIME()) WHERE KhoaBam=@key;
        ELSE IF @count < 10
          UPDATE dbo.GioiHanDangNhap SET SoLan=SoLan+1 WHERE KhoaBam=@key;
        COMMIT;
        SELECT CASE WHEN @count >= 10 AND @until > SYSUTCDATETIME() THEN 0 ELSE 1 END AS allowed;
      END TRY
      BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK;
        THROW;
      END CATCH`);
    return Boolean(result.recordset[0].allowed);
  },
  async createSession(tokenHash, user, oldHash) {
    await (await request()).input('hash', sql.Char(64), tokenHash)
      .input('old', sql.Char(64), oldHash).input('id', sql.Int, user.id)
      .input('minutes', sql.Int, sessionMinutes(user))
      .input('passwordHash', sql.NVarChar(255), user.passwordHash).query(`
        SET XACT_ABORT ON;
        BEGIN TRANSACTION;
        DELETE FROM dbo.PhienDangNhap WHERE MaBam=@old;
        INSERT dbo.PhienDangNhap(MaBam,MaTaiKhoan,MatKhauBamLucTao,HetHanLuc)
        VALUES(@hash,@id,@passwordHash,DATEADD(MINUTE,@minutes,SYSUTCDATETIME()));
        COMMIT;`);
  },
  async findSession(hash) {
    return (await (await request()).input('hash', sql.Char(64), hash).query(`${await selection()}
      JOIN dbo.PhienDangNhap p ON p.MaTaiKhoan=t.MaTaiKhoan
      WHERE p.MaBam=@hash AND p.HetHanLuc>SYSUTCDATETIME() AND p.MatKhauBamLucTao=t.MatKhauBam`)).recordset[0];
  },
  async deleteSession(hash) {
    await (await request()).input('hash', sql.Char(64), hash)
      .query('DELETE FROM dbo.PhienDangNhap WHERE MaBam=@hash');
  },
};
