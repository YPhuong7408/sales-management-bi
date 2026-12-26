import sql from 'mssql';
import { getPool } from '../config/db.js';

async function transaction(work) {
  const pool = await getPool();
  const status = await pool.request().query(`SELECT CASE WHEN DB_NAME()=N'QuanLyBanHangBI'
    AND OBJECT_ID(N'dbo.AdminThuongTruc',N'U') IS NOT NULL THEN 1 ELSE 0 END AS ready`);
  if (!status.recordset[0].ready) throw new Error('EMAIL_SCHEMA_NOT_READY');
  const tx = new sql.Transaction(pool);
  await tx.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
  try { const value = await work(tx); await tx.commit(); return value; }
  catch (error) { await tx.rollback().catch(() => {}); throw error; }
}
const request = tx => new sql.Request(tx);
export const emailRepository = {
  async issue({ email, purpose, hash }) {
    if (purpose !== 'Reset') return false;
    return transaction(async tx => {
      const person = (await request(tx).input('email', sql.VarChar(254), email).query(`
        SELECT t.MaTaiKhoan AS accountId,n.MaNhanVien AS employeeId,t.MatKhauBam AS currentHash
        FROM dbo.TaiKhoan t WITH(UPDLOCK,HOLDLOCK)
        JOIN dbo.NhanVien n ON n.MaNhanVien=t.MaNhanVien JOIN dbo.VaiTro v ON v.MaVaiTro=t.MaVaiTro
        LEFT JOIN dbo.CuaHang c ON c.MaCuaHang=n.MaCuaHang
        LEFT JOIN dbo.PhanCongKhoTong pc ON pc.MaTaiKhoan=t.MaTaiKhoan AND pc.DangHoatDong=1
        LEFT JOIN dbo.Kho wk ON wk.MaKho=pc.MaKho AND wk.LoaiKho='Central' AND wk.DangHoatDong=1
        WHERE t.EmailDangNhap=@email AND (t.EmailXacNhanLuc IS NOT NULL OR t.DoAdminCap=1)
        AND t.DangHoatDong=1 AND n.DangHoatDong=1
        AND (v.KyHieuVaiTro='Admin'
          OR (v.KyHieuVaiTro IN ('Staff','StoreManager') AND c.DangHoatDong=1)
          OR (v.KyHieuVaiTro IN ('WarehouseManager','WarehouseStaff') AND wk.MaKho IS NOT NULL))`)).recordset[0];
      if (!person) return false;
      await request(tx).input('hash', sql.Char(64), hash).input('employee', sql.Int, person.employeeId)
        .input('account', sql.Int, person.accountId).input('email', sql.VarChar(254), email)
        .input('current', sql.NVarChar(255), person.currentHash).query(`
          INSERT dbo.TokenEmail(MaBam,MaNhanVien,MaTaiKhoan,Email,MucDich,MatKhauBamLucYeuCau,HetHanLuc,TrangThaiGui)
          VALUES(@hash,@employee,@account,@email,'Reset',@current,DATEADD(MINUTE,30,SYSUTCDATETIME()),'Pending')`);
      return true;
    });
  },
  async delivery(hash, sent) {
    return transaction(async tx => {
      const row = (await request(tx).input('hash', sql.Char(64), hash).query(`
        SELECT MaTaiKhoan AS accountId FROM dbo.TokenEmail WITH(UPDLOCK,HOLDLOCK)
        WHERE MaBam=@hash AND MucDich='Reset' AND TrangThaiGui='Pending'`)).recordset[0];
      if (!row) throw new Error('DELIVERY_NOT_PENDING');
      await request(tx).input('hash', sql.Char(64), hash).input('sent', sql.Bit, sent)
        .input('account', sql.Int, row.accountId).query(`
          IF @sent=1 UPDATE dbo.TokenEmail SET DaSuDungLuc=SYSUTCDATETIME()
            WHERE MaTaiKhoan=@account AND MucDich='Reset' AND MaBam<>@hash AND TrangThaiGui='Sent' AND DaSuDungLuc IS NULL;
          UPDATE dbo.TokenEmail SET TrangThaiGui=CASE WHEN @sent=1 THEN 'Sent' ELSE 'Failed' END WHERE MaBam=@hash;`);
    });
  },
  async consume({ hash, purpose, passwordHash }) {
    if (purpose !== 'Reset') return false;
    return transaction(async tx => {
      const token = (await request(tx).input('hash', sql.Char(64), hash).query(`
        SELECT MaNhanVien AS employeeId,MaTaiKhoan AS accountId,Email AS email,MatKhauBamLucYeuCau AS currentHash
        FROM dbo.TokenEmail WITH(UPDLOCK,HOLDLOCK) WHERE MaBam=@hash AND MucDich='Reset'
          AND TrangThaiGui='Sent' AND DaSuDungLuc IS NULL AND HetHanLuc>SYSUTCDATETIME()`)).recordset[0];
      if (!token) return false;
      const result = await request(tx).input('employee', sql.Int, token.employeeId)
        .input('email', sql.VarChar(254), token.email).input('account', sql.Int, token.accountId)
        .input('password', sql.NVarChar(255), passwordHash).input('current', sql.NVarChar(255), token.currentHash).query(`
          UPDATE t SET MatKhauBam=@password
          FROM dbo.TaiKhoan t WITH(UPDLOCK,HOLDLOCK)
          JOIN dbo.NhanVien n ON n.MaNhanVien=t.MaNhanVien JOIN dbo.VaiTro v ON v.MaVaiTro=t.MaVaiTro
          LEFT JOIN dbo.CuaHang c ON c.MaCuaHang=n.MaCuaHang
          LEFT JOIN dbo.PhanCongKhoTong pc ON pc.MaTaiKhoan=t.MaTaiKhoan AND pc.DangHoatDong=1
          LEFT JOIN dbo.Kho wk ON wk.MaKho=pc.MaKho AND wk.LoaiKho='Central' AND wk.DangHoatDong=1
          WHERE t.MaTaiKhoan=@account AND t.MaNhanVien=@employee AND t.EmailDangNhap=@email
            AND (t.EmailXacNhanLuc IS NOT NULL OR t.DoAdminCap=1) AND t.MatKhauBam=@current
            AND t.DangHoatDong=1 AND n.DangHoatDong=1
            AND (v.KyHieuVaiTro='Admin'
              OR (v.KyHieuVaiTro IN ('Staff','StoreManager') AND c.DangHoatDong=1)
              OR (v.KyHieuVaiTro IN ('WarehouseManager','WarehouseStaff') AND wk.MaKho IS NOT NULL));
          SELECT @@ROWCOUNT AS changed;`);
      if (!result.recordset[0].changed) return false;
      await request(tx).input('account', sql.Int, token.accountId).query(`
        UPDATE dbo.TokenEmail SET DaSuDungLuc=SYSUTCDATETIME() WHERE MaTaiKhoan=@account AND DaSuDungLuc IS NULL;
        DELETE FROM dbo.PhienDangNhap WHERE MaTaiKhoan=@account;`);
      return true;
    });
  },
};
