import sql from 'mssql';
import { getPool } from '../config/db.js';
const projection = `MaKhachHang AS id,KyHieuKhachHang AS code,HoTen AS name,SoDienThoai AS phone,ThuDienTu AS email,DiaChi AS address,NgayTao AS createdAt`;
const fail = code => Object.assign(new Error(code), { code });
export function createCustomerRepository(poolProvider = getPool) {
  async function pool() {
    const p = await poolProvider();
    const target = await p.request().query('SELECT DB_NAME() AS name');
    if (target.recordset[0].name !== 'QuanLyBanHangBI' && !/^SalesBI_CustomersTest_[A-Za-z0-9_]+$/.test(target.recordset[0].name)) throw fail('CUSTOMER_DB_TARGET');
    return p;
  }
  function fields(request, value) {
    return request.input('code', sql.VarChar(20), value.code).input('name', sql.NVarChar(120), value.name)
      .input('phone', sql.VarChar(20), value.phone).input('email', sql.VarChar(120), value.email).input('address', sql.NVarChar(255), value.address);
  }
  async function atomic(work) {
    const tx = new sql.Transaction(await pool()); await tx.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
    try { const result = await work(tx); await tx.commit(); return result; }
    catch (e) { await tx.rollback().catch(() => {}); if ([2601,2627].includes(e.number)) throw fail('CUSTOMER_DUPLICATE'); throw e; }
  }
  async function duplicates(request) {
    return (await request.query(`SELECT MaKhachHang AS id FROM dbo.KhachHang WITH(UPDLOCK,HOLDLOCK)
      WHERE (@id IS NULL OR MaKhachHang<>@id) AND (KyHieuKhachHang=@code OR (@phone IS NOT NULL AND REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(SoDienThoai,' ',''),'-',''),'.',''),'(',''),')','')=@phone))`)).recordset;
  }
  const api = {
    async list({ search, page, pageSize }) {
      const result = await (await pool()).request().input('search', sql.NVarChar(200), search)
        .input('phoneSearch', sql.VarChar(200), search.replace(/[\s().-]/g, ''))
        .input('offset',sql.Int,(page-1)*pageSize).input('limit',sql.Int,pageSize).query(`SELECT ${projection} FROM dbo.KhachHang
        WHERE @search=N'' OR CHARINDEX(@search,HoTen)>0 OR CHARINDEX(@search,KyHieuKhachHang)>0 OR (@phoneSearch<>'' AND CHARINDEX(@phoneSearch,REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(SoDienThoai,' ',''),'-',''),'.',''),'(',''),')',''))>0)
        ORDER BY MaKhachHang DESC OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY;
        SELECT COUNT(*) AS total FROM dbo.KhachHang WHERE @search=N'' OR CHARINDEX(@search,HoTen)>0 OR CHARINDEX(@search,KyHieuKhachHang)>0 OR (@phoneSearch<>'' AND CHARINDEX(@phoneSearch,REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(SoDienThoai,' ',''),'-',''),'.',''),'(',''),')',''))>0);`);
      return { data: result.recordsets[0], pagination: {page,pageSize,total:result.recordsets[1][0].total} };
    },
    async get(id) {
      const result = await (await pool()).request().input('id',sql.Int,id).query(`SELECT ${projection} FROM dbo.KhachHang WHERE MaKhachHang=@id`);
      if (!result.recordset.length) throw fail('CUSTOMER_NOT_FOUND'); return result.recordset[0];
    },
    async save(id,value) {
      return atomic(async tx => {
        const check = fields(new sql.Request(tx),value).input('id',sql.Int,id);
        if ((await duplicates(check)).length) throw fail('CUSTOMER_DUPLICATE');
        const result = await fields(new sql.Request(tx),value).input('id',sql.Int,id).query(id === null ?
          `INSERT dbo.KhachHang(KyHieuKhachHang,HoTen,SoDienThoai,ThuDienTu,DiaChi) OUTPUT inserted.MaKhachHang AS id VALUES(@code,@name,@phone,@email,@address)` :
          `UPDATE dbo.KhachHang SET KyHieuKhachHang=@code,HoTen=@name,SoDienThoai=@phone,ThuDienTu=@email,DiaChi=@address OUTPUT inserted.MaKhachHang AS id WHERE MaKhachHang=@id`);
        if (!result.recordset.length) throw fail('CUSTOMER_NOT_FOUND'); return result.recordset[0].id;
      });
    },
    async existing() { return (await (await pool()).request().query('SELECT KyHieuKhachHang AS code,SoDienThoai AS phone FROM dbo.KhachHang')).recordset; },
    async importRows(rows, mode) {
      return atomic(async tx => {
        const results=[];
        for (const row of rows) {
          if (row.status === 'duplicate') { results.push({...row,status:'skipped'}); continue; }
          if (row.errors.length) { results.push({...row,status:'failed'}); continue; }
          if ((await duplicates(fields(new sql.Request(tx),row.value).input('id',sql.Int,null))).length) {
            if(mode==='strict') throw fail('IMPORT_CONFLICT');
            results.push({...row,status:'skipped',errors:['Trùng mã hoặc số điện thoại trong database tại lúc nhập.']}); continue;
          }
          await fields(new sql.Request(tx),row.value).query('INSERT dbo.KhachHang(KyHieuKhachHang,HoTen,SoDienThoai,ThuDienTu,DiaChi) VALUES(@code,@name,@phone,@email,@address)');
          results.push({...row,status:'success'});
        }
        return results;
      });
    },
    async orders(id, user, {page,pageSize}) {
      await api.get(id);
      const scope = user.role === 'Admin' ? null : user.storeId;
      if (user.role !== 'Admin' && (!Number.isSafeInteger(scope) || scope < 1)) throw fail('CUSTOMER_HISTORY_FORBIDDEN');
      const result=await (await pool()).request().input('id',sql.Int,id).input('store',sql.Int,scope)
        .input('offset',sql.Int,(page-1)*pageSize).input('limit',sql.Int,pageSize).query(`
        SELECT d.MaDonHangBan AS id,d.SoDonHang AS code,d.NgayTao AS createdAt,d.TrangThai AS status,
          CONVERT(VARCHAR(40),d.TongTien) AS total,d.MaCuaHang AS storeId,c.TenCuaHang AS storeName,n.HoTen AS employeeName
        FROM dbo.DonHangBan d JOIN dbo.CuaHang c ON c.MaCuaHang=d.MaCuaHang JOIN dbo.NhanVien n ON n.MaNhanVien=d.MaNhanVien
        WHERE d.MaKhachHang=@id AND (@store IS NULL OR d.MaCuaHang=@store) ORDER BY d.MaDonHangBan DESC OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY;
        SELECT COUNT(*) AS total FROM dbo.DonHangBan WHERE MaKhachHang=@id AND (@store IS NULL OR MaCuaHang=@store);`);
      return {data:result.recordsets[0],pagination:{page,pageSize,total:result.recordsets[1][0].total}};
    },
  };
  return api;
}
export const customerRepository = createCustomerRepository();
