import sql from 'mssql';
import { getDatabaseConfig } from '../src/config/db.js';

const config = getDatabaseConfig();
if (!['QuanLyBanHangBI', 'SalesBI_HistoryDemo_2026113002'].includes(config.database)) {
  throw new Error('Audit chỉ đọc database vận hành hoặc database demo BI đã được cho phép.');
}
const pool = await new sql.ConnectionPool(config).connect();
try {
  const result = await pool.request().query(`
    SELECT DB_NAME() AS databaseName;
    SELECT t.name AS tableName,c.name AS columnName,TYPE_NAME(c.user_type_id) AS dataType,c.is_nullable AS nullable
      FROM sys.tables t JOIN sys.columns c ON c.object_id=t.object_id JOIN sys.schemas s ON s.schema_id=t.schema_id
      WHERE s.name='dbo' AND (t.name IN('PhieuNhapHang','ChiTietPhieuNhap') OR c.name LIKE '%NhaCungCap%')
      ORDER BY t.name,c.column_id;
    SELECT o.type_desc,OBJECT_SCHEMA_NAME(m.object_id) AS schemaName,o.name AS objectName
      FROM sys.sql_modules m JOIN sys.objects o ON o.object_id=m.object_id
      WHERE m.definition LIKE '%NhaCungCap%' ORDER BY o.type_desc,o.name;
    SELECT (SELECT COUNT_BIG(*) FROM dbo.PhieuNhapHang) AS receiptRows,
      (SELECT COUNT_BIG(*) FROM dbo.PhieuNhapHang WHERE TrangThai='Confirmed') AS confirmedReceipts,
      (SELECT COUNT_BIG(*) FROM dbo.DonHangBan WHERE TrangThai='Completed') AS completedSales,
      (SELECT COUNT_BIG(*) FROM dbo.ChiTietPhieuNhap) AS receiptLines;
    SELECT CASE WHEN OBJECT_ID('dbo.NhaCungCap','U') IS NULL THEN 1 ELSE 0 END AS supplierTableRemoved,
      CASE WHEN COL_LENGTH('dbo.PhieuNhapHang','MaNhaCungCap') IS NULL THEN 1 ELSE 0 END AS receiptSupplierColumnRemoved,
      CASE WHEN COL_LENGTH('dbo.ChiTietPhieuNhap','MaLoNhaCungCap') IS NULL THEN 1 ELSE 0 END AS supplierLotColumnRemoved,
      HAS_PERMS_BY_NAME('dbo.PhieuNhapHang','OBJECT','SELECT') AS canReadReceipts,
      HAS_PERMS_BY_NAME('dbo.ChiTietPhieuNhap','OBJECT','SELECT') AS canReadReceiptLines;
  `);
  console.log(JSON.stringify({
    database: result.recordsets[0][0],
    receiptColumns: result.recordsets[1],
    supplierSqlReferences: result.recordsets[2],
    operationalCounts: result.recordsets[3][0],
    supplierlessChecks: result.recordsets[4][0],
  }, null, 2));
} finally { await pool.close(); }
