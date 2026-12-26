import sql from 'mssql';
import {getPool} from '../config/db.js';
import {fail,priceVoucher,normalizeCode,validate} from './domain.js';

const columns=`v.Id id,v.Ma code,v.Ten name,v.MoTa description,v.Loai type,
 CONVERT(varchar(40),v.GiaTri) [value],CONVERT(varchar(40),v.MucTran) cap,
 CONVERT(varchar(40),v.ToiThieu) minimum,v.BatDau [start],v.KetThuc [end],
 v.GioiHan [limit],v.MoiKhach perCustomer,v.HoatDong active,v.NgayTao createdAt,
 v.CapNhat updatedAt,CONVERT(char(16),CONVERT(binary(8),v.PhienBan),2) version,SYSUTCDATETIME() now`;

export async function applyVoucher(req,quote,body,locked=false){
  if(body.voucherCode==null) return quote;
  const code=normalizeCode(body.voucherCode);
  // Take the update lock before counting uses. Keep it through FEFO and ledger insert.
  const result=await req.input('code',sql.VarChar(32),code)
    .input('customer',sql.Int,body.customerId??null).query(`
    DECLARE @id int;
    SELECT @id=Id FROM dbo.MaGiamGia ${locked?'WITH(UPDLOCK,HOLDLOCK)':''} WHERE Ma=@code;
    SELECT ${columns},u.used,u.customerUsed FROM dbo.MaGiamGia v
    CROSS APPLY (SELECT COUNT(*) used,COUNT(CASE WHEN MaKhachHang=@customer THEN 1 END) customerUsed
      FROM dbo.LuotDungMa WHERE IdMaGiam=v.Id) u WHERE v.Id=@id AND v.Ma=@code;`);
  return priceVoucher(quote,result.recordset[0],body.customerId);
}

export async function list(id=null){
  const result=await (await getPool()).request().input('id',sql.Int,id).query(`
    SELECT ${columns},u.used,v.GioiHan-u.used remaining,
      CONVERT(varchar(40),ISNULL(u.beforeAmount,0)) beforeAmount,
      CONVERT(varchar(40),ISNULL(u.afterAmount,0)) afterAmount,
      CONVERT(varchar(40),ISNULL(u.saved,0)) saved,
      CASE WHEN v.HoatDong=0 THEN 'disabled' WHEN v.KetThuc<=SYSUTCDATETIME() THEN 'expired'
       WHEN v.BatDau>SYSUTCDATETIME() THEN 'pending' WHEN u.used>=v.GioiHan THEN 'exhausted'
       ELSE 'active' END status
    FROM dbo.MaGiamGia v CROSS APPLY (
      SELECT COUNT(*) used,SUM(TruocMa) beforeAmount,SUM(TongTien) afterAmount,SUM(GiamTheoMa) saved
      FROM dbo.vw_HieuQuaMaGiam WHERE IdMaGiam=v.Id) u
    WHERE @id IS NULL OR v.Id=@id ORDER BY u.used DESC,v.Id DESC;
    IF @id IS NOT NULL SELECT SoDonHang code,MaKhachHang customerId,MaCuaHang storeId,NgayHoanTat completedAt,
      CONVERT(varchar(40),TruocMa) beforeAmount,CONVERT(varchar(40),GiamTheoMa) saved,
      CONVERT(varchar(40),TongTien) afterAmount FROM dbo.vw_HieuQuaMaGiam
      WHERE IdMaGiam=@id ORDER BY NgayHoanTat DESC;`);
  if(!id) return result.recordset;
  if(!result.recordset.length) fail('Không tìm thấy mã.',404);
  return {...result.recordset[0],history:result.recordsets[1]};
}

export async function save(body,id=null){
  const v=validate(body);
  if(id&&!/^[A-F0-9]{16}$/.test(v.version)) fail('Thiếu phiên bản hợp lệ.');
  const req=(await getPool()).request();
  for(const [key,type] of Object.entries({code:sql.VarChar(32),name:sql.NVarChar(150),
    description:sql.NVarChar(500),type:sql.VarChar(8),value:sql.VarChar(40),cap:sql.VarChar(40),
    minimum:sql.VarChar(40),start:sql.DateTime2(3),end:sql.DateTime2(3),limit:sql.Int,
    perCustomer:sql.Int,active:sql.Bit})) req.input(key,type,v[key]??null);
  const result=await req.input('id',sql.Int,id).input('version',sql.Char(16),id?v.version:null).query(id?
    `UPDATE dbo.MaGiamGia WITH(UPDLOCK,HOLDLOCK) SET Ten=@name,MoTa=@description,Loai=@type,GiaTri=@value,
      MucTran=@cap,ToiThieu=@minimum,BatDau=@start,KetThuc=@end,GioiHan=@limit,MoiKhach=@perCustomer,
      HoatDong=@active,CapNhat=SYSUTCDATETIME() OUTPUT inserted.Id id
      WHERE Id=@id AND Ma=@code AND PhienBan=CONVERT(binary(8),@version,2)
      AND @limit>=(SELECT COUNT(*) FROM dbo.LuotDungMa WHERE IdMaGiam=@id)`:
    `INSERT dbo.MaGiamGia(Ma,Ten,MoTa,Loai,GiaTri,MucTran,ToiThieu,BatDau,KetThuc,GioiHan,MoiKhach,HoatDong)
      OUTPUT inserted.Id id VALUES(@code,@name,@description,@type,@value,@cap,@minimum,@start,@end,@limit,@perCustomer,@active)`);
  if(!result.recordset.length) fail('Mã đã thay đổi, bị đổi định danh hoặc giới hạn thấp hơn số lượt đã dùng. Hãy tải lại.',409);
  return result.recordset[0];
}
