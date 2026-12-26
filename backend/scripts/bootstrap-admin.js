// Prepared provisioning tool. Not executed automatically by the server or tests.
import sql from 'mssql';
import { getPool, closeDatabase } from '../src/config/db.js';
import { hashPassword } from '../src/auth/security.js';
import { normalizeEmail } from '../src/auth/email-routes.js';

try {
  const { BOOTSTRAP_USERNAME: username, BOOTSTRAP_PASSWORD: password,
    BOOTSTRAP_EMPLOYEE_CODE: code, BOOTSTRAP_NAME: name } = process.env;
  const email = normalizeEmail(process.env.BOOTSTRAP_EMAIL);
  if (!process.argv.includes('--execute')) throw new Error('Explicit execution flag required');
  if (!email || !/^[A-Za-z0-9_.-]{3,80}$/.test(username ?? '') || typeof password !== 'string' ||
    password.length < 12 || password.length > 128 || !/^[A-Za-z0-9_-]{1,20}$/.test(code ?? '') ||
    !name?.trim() || name.trim().length > 120) throw new Error('Invalid provisioning input');
  const hash = await hashPassword(password);
  delete process.env.BOOTSTRAP_PASSWORD;
  const pool = await getPool();
  await pool.request().input('username', sql.VarChar(80), username)
    .input('password', sql.NVarChar(255), hash).input('code', sql.VarChar(20), code)
    .input('name', sql.NVarChar(120), name.trim()).input('email', sql.VarChar(254), email).query(`
      SET XACT_ABORT ON;
      IF DB_NAME() <> N'QuanLyBanHangBI' THROW 54101, N'Sai database.', 1;
      IF OBJECT_ID(N'dbo.AdminThuongTruc',N'U') IS NULL THROW 54102, N'Chua co migration bao ve Admin.', 1;
      BEGIN TRY
        BEGIN TRANSACTION;
        IF EXISTS(SELECT 1 FROM dbo.TaiKhoan WITH (UPDLOCK,HOLDLOCK))
          THROW 54103, N'Chi khoi tao khi chua co tai khoan.', 1;
        DECLARE @role INT, @employee INT;
        SELECT @role=MaVaiTro FROM dbo.VaiTro WITH (UPDLOCK,HOLDLOCK) WHERE KyHieuVaiTro='Admin';
        IF @role IS NULL
        BEGIN
          INSERT dbo.VaiTro(KyHieuVaiTro,TenVaiTro) VALUES('Admin',N'Quản trị viên');
          SET @role=SCOPE_IDENTITY();
        END;
        IF NOT EXISTS(SELECT 1 FROM dbo.VaiTro WITH (UPDLOCK,HOLDLOCK) WHERE KyHieuVaiTro='Staff')
          INSERT dbo.VaiTro(KyHieuVaiTro,TenVaiTro) VALUES('Staff',N'Nhân viên cửa hàng');
        IF NOT EXISTS(SELECT 1 FROM dbo.VaiTro WITH (UPDLOCK,HOLDLOCK) WHERE KyHieuVaiTro='StoreManager')
          INSERT dbo.VaiTro(KyHieuVaiTro,TenVaiTro) VALUES('StoreManager',N'Quản lý cửa hàng');
        SELECT @employee=MaNhanVien FROM dbo.NhanVien WITH (UPDLOCK,HOLDLOCK) WHERE KyHieuNhanVien=@code;
        IF @employee IS NULL
        BEGIN
          INSERT dbo.NhanVien(KyHieuNhanVien,HoTen) VALUES(@code,@name);
          SET @employee=SCOPE_IDENTITY();
        END
        ELSE IF NOT EXISTS(SELECT 1 FROM dbo.NhanVien WHERE MaNhanVien=@employee AND HoTen=@name AND DangHoatDong=1)
          THROW 54104, N'Ho so nhan vien khong khop.', 1;
        INSERT dbo.TaiKhoan(TenDangNhap,MatKhauBam,MaNhanVien,MaVaiTro,EmailDangNhap,DoAdminCap)
          VALUES(@username,@password,@employee,@role,@email,1);
        DECLARE @account INT=CONVERT(INT,SCOPE_IDENTITY());
        INSERT dbo.AdminThuongTruc(Khoa,MaTaiKhoan) VALUES(1,@account);
        COMMIT;
      END TRY
      BEGIN CATCH
        IF @@TRANCOUNT>0 ROLLBACK;
        THROW;
      END CATCH`);
  console.log('Đã tạo tài khoản Admin đầu tiên. Không xuất mật khẩu hoặc hash.');
} catch {
  console.error('Không tạo Admin. Kiểm tra phê duyệt, --execute, thông tin đầu vào, database, quyền cấp tài khoản và trạng thái dữ liệu.');
  process.exitCode = 1;
} finally {
  delete process.env.BOOTSTRAP_PASSWORD;
  await closeDatabase();
}
