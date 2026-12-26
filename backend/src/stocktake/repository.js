import sql from 'mssql';
import {getPool} from '../config/db.js';
import {warehouseRepository} from '../warehouse/repository.js';
import {warehouseError} from '../warehouse/domain.js';
const allowed=`(@admin=1 OR k.MaCuaHang=@store OR (k.LoaiKho='Central' AND EXISTS(SELECT 1 FROM dbo.QuyenKho q WHERE q.MaKho=k.MaKho AND q.MaTaiKhoan=@account AND q.HanhDong IN('Read','Transfer'))))`;
export function createStocktakeRepository(provider=getPool,warehouseStore=warehouseRepository){
 const scope=(r,u)=>r.input('admin',sql.Bit,u.role==='Admin').input('store',sql.Int,u.storeId??null).input('account',sql.Int,u.id??null);
 async function pool(){const p=await provider();const row=(await p.request().query("SELECT DB_NAME() AS name,CASE WHEN OBJECT_ID('dbo.usp_KiemKeKho') IS NULL THEN 0 ELSE 1 END AS ready")).recordset[0];if(row.name!=='QuanLyBanHangBI'&&!/^SalesBI_WarehouseTest_\d+$/.test(row.name))throw warehouseError('WAREHOUSE_TARGET');if(!row.ready)throw warehouseError('STOCKTAKE_NOT_READY');return p;}
 const api={
 async ready(){return Boolean((await(await provider()).request().query("SELECT CASE WHEN OBJECT_ID('dbo.usp_KiemKeKho') IS NULL THEN 0 ELSE 1 END AS ready")).recordset[0].ready);},
 async list(user,page){return {data:(await scope((await pool()).request(),user).input('offset',sql.Int,(page-1)*20).query(`SELECT h.MaKiemKe AS id,h.MaKho AS warehouseId,k.TenKho AS warehouseName,h.LyDo AS reason,h.TrangThai AS status,h.NgayTao AS createdAt,n.HoTen AS employeeName FROM dbo.KiemKeKho h JOIN dbo.Kho k ON k.MaKho=h.MaKho JOIN dbo.NhanVien n ON n.MaNhanVien=h.MaNhanVien WHERE ${allowed} ORDER BY h.MaKiemKe DESC OFFSET @offset ROWS FETCH NEXT 21 ROWS ONLY`)).recordset,page};},
 async get(user,id){const r=await scope((await pool()).request(),user).input('id',sql.Int,id).query(`SELECT h.MaKiemKe AS id,h.MaKho AS warehouseId,k.TenKho AS warehouseName,h.LyDo AS reason,h.TrangThai AS status,h.MaNhanVien AS employeeId,h.MaTaiKhoan AS accountId,h.AdminCucBo AS localCreator,h.NgayTao AS createdAt,h.NgayXuLy AS reviewedAt,h.LyDoXuLy AS reviewReason,n.HoTen AS employeeName,v.HoTen AS reviewerName,LOWER(CONVERT(VARCHAR(16),CONVERT(VARBINARY(8),h.PhienBan),2)) AS version FROM dbo.KiemKeKho h JOIN dbo.Kho k ON k.MaKho=h.MaKho JOIN dbo.NhanVien n ON n.MaNhanVien=h.MaNhanVien LEFT JOIN dbo.NhanVien v ON v.MaNhanVien=h.MaNhanVienDuyet WHERE h.MaKiemKe=@id AND ${allowed};
 SELECT d.MaLo AS lotId,l.MaLoQuanLy AS lotCode,p.TenSanPham AS name,d.DonViSnapshot AS unit,d.TonLucDem AS bookStock,d.SoLuongThucTe AS counted FROM dbo.ChiTietKiemKeKho d JOIN dbo.KiemKeKho h ON h.MaKiemKe=d.MaKiemKe JOIN dbo.Kho k ON k.MaKho=h.MaKho JOIN dbo.LoHang l ON l.MaLo=d.MaLo JOIN dbo.SanPham p ON p.MaSanPham=d.MaSanPham WHERE d.MaKiemKe=@id AND ${allowed} ORDER BY d.MaSanPham,d.MaLo;`);if(!r.recordsets[0].length)throw warehouseError('WAREHOUSE_NOT_FOUND');return {...r.recordsets[0][0],items:r.recordsets[1]};},
 async action(user,action,body,id=null){if(user.role!=='Admin'&&body.employeeId!=null&&body.employeeId!==user.employeeId)throw warehouseError('WAREHOUSE_FORBIDDEN');
 const employee=user.role==='Admin'?body.employeeId:user.employeeId;if(!Number.isInteger(employee)||employee<1)throw warehouseError('WAREHOUSE_EMPLOYEE');
 const r=await(await pool()).request().input('Action',sql.VarChar(10),action).input('TaiKhoan',sql.Int,user.id??null).input('NhanVien',sql.Int,employee).input('Local',sql.Bit,user.localAdmin===true&&user.role==='Admin').input('Kho',sql.Int,body.warehouseId??null).input('Id',sql.Int,id).input('Reason',sql.NVarChar(300),body.reason).input('Items',sql.NVarChar(sql.MAX),body.items?JSON.stringify(body.items):null).input('Key',sql.VarChar(24),body.key??null).input('Version',sql.VarBinary(8),body.version?Buffer.from(body.version,'hex'):null).execute('dbo.usp_KiemKeKho');return r.recordset[0].id;
 },
 };return api;
}
export const stocktakeRepository=createStocktakeRepository();
