// Checks configuration, SQL capabilities and optional SMTP authentication; never sends email.
import '../src/config/env.js';
import { createMailer } from '../src/auth/mailer.js';
import { getPool, closeDatabase } from '../src/config/db.js';

let failed = false;
const mailer = createMailer();
try {
  mailer.assertReady();
  console.log('PASS: SMTP và APP_ORIGIN đã cấu hình hợp lệ.');
  if (process.argv.includes('--connect')) {
    await mailer.verify();
    console.log('PASS: kết nối và xác thực SMTP. Chưa gửi email.');
  }
} catch (error) {
  failed = true;
  const message = ['SMTP_NOT_CONFIGURED', 'INVALID_MAIL_ORIGIN'].includes(error.message)
    ? 'Thiếu/sai SMTP hoặc APP_ORIGIN trong backend/.env.'
    : 'Không xác thực được SMTP. Kiểm tra cấu hình và kết nối mạng.';
  console.error(message);
}
try {
  const pool = await getPool();
  const row = (await pool.request().query(`SELECT
    CASE WHEN DB_NAME()=N'QuanLyBanHangBI' AND OBJECT_ID('dbo.TokenEmail','U') IS NOT NULL
      AND OBJECT_ID('dbo.AdminThuongTruc','U') IS NOT NULL THEN 1 ELSE 0 END AS schemaReady,
    HAS_PERMS_BY_NAME('dbo.TokenEmail','OBJECT','SELECT') AS tokenRead,
    HAS_PERMS_BY_NAME('dbo.TokenEmail','OBJECT','INSERT') AS tokenInsert,
    HAS_PERMS_BY_NAME('dbo.TokenEmail','OBJECT','UPDATE') AS tokenUpdate,
    HAS_PERMS_BY_NAME('dbo.TaiKhoan','OBJECT','UPDATE','MatKhauBam','COLUMN') AS passwordUpdate,
    HAS_PERMS_BY_NAME('dbo.PhienDangNhap','OBJECT','DELETE') AS sessionRevoke`)).recordset[0];
  if (!Object.values(row).every(value => value === 1)) throw new Error('EMAIL_PERMISSIONS');
  console.log('PASS: schema và quyền SQL cho đặt lại mật khẩu. Không ghi dữ liệu.');
} catch {
  failed = true;
  console.error('Chưa xác minh được schema/quyền SQL đặt lại mật khẩu.');
} finally { await closeDatabase(); }
if (failed) process.exitCode = 1;
