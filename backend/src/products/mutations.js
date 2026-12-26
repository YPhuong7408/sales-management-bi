import sql from 'mssql';
import { createHash } from 'node:crypto';
import { getPool } from '../config/db.js';
const fail = code => Object.assign(new Error(code), { code });
export function productBody(body) {
  const keys=['sku','name','categoryId','brand','unit','capacity','pack','sourceReference','sourceUrl','note','price','active','reorderLevel','version'];
  if (!body || typeof body!=='object' || Array.isArray(body) || Object.keys(body).some(k=>!keys.includes(k))) throw fail('PRODUCT_VALIDATION');
  const string=(key,max,required=false)=>{
    const value=body[key]??'';if(typeof value!=='string'||value.trim().length>max||(required&&!value.trim()))throw fail('PRODUCT_VALIDATION');return value.trim()||null;
  };
  const sku=string('sku',40,true),name=string('name',200,true);
  if(!/^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(sku)||!Number.isSafeInteger(body.categoryId)||body.categoryId<1||body.categoryId>2147483647||typeof body.active!=='boolean')throw fail('PRODUCT_VALIDATION');
  let price=body.price;
  if(price!==null){if(typeof price!=='string'||!/^\d{1,16}(\.\d{1,2})?$/.test(price))throw fail('PRODUCT_VALIDATION');const [whole,fraction='']=price.split('.');price=BigInt(whole).toString()+'.'+fraction.padEnd(2,'0');}
  const reorderLevel=body.reorderLevel??10;if(!Number.isInteger(reorderLevel)||reorderLevel<0||reorderLevel>2147483647)throw fail('PRODUCT_VALIDATION');
  const sourceUrl=string('sourceUrl',1000);
  if(sourceUrl){try{if(!['http:','https:'].includes(new URL(sourceUrl).protocol))throw Error();}catch{throw fail('PRODUCT_VALIDATION');}}
  if(body.version!==undefined&&!/^[a-f0-9]{64}$/.test(body.version))throw fail('PRODUCT_VALIDATION');
  return {sku,name,categoryId:body.categoryId,brand:string('brand',100),unit:string('unit',30),capacity:string('capacity',100),pack:string('pack',150),
    sourceReference:string('sourceReference',40),sourceUrl,note:string('note',1000),price,active:body.active,reorderLevel,...(body.version?{version:body.version}:{})};
}
const projection=`p.MaSanPham AS id,p.MaHangHoa AS sku,p.TenSanPham AS name,p.MaNhomSanPham AS categoryId,p.ThuongHieu AS brand,
 p.DonViTinh AS unit,p.DungTich AS capacity,p.QuyCach AS pack,p.MaThamChieuNguon AS sourceReference,p.NguonThamKhao AS sourceUrl,
 p.GhiChu AS note,CONVERT(VARCHAR(40),p.GiaBan) AS price,p.DangHoatDong AS active,p.NguongNhapLai AS reorderLevel`;
// All current direct product FKs audited in QuanLyBanHangBI; indirect lot and
// reservation data is protected by LoHang/request rows. FK constraints remain
// the final atomic delete guard if another referencing module is added later.
const references=['TonKho_TruocKhoLo','ChiTietYeuCauCapHang','ChiTietDieuChinhKho','LichSuBienDongKho','LoHang','CauHinhTonKho','ChiTietPhieuNhap','ChiTietDonHangBan'];
const linked=references.map(table=>`EXISTS(SELECT 1 FROM dbo.${table} WITH(HOLDLOCK) WHERE MaSanPham=@id)`).join(' OR ');
const version=row=>createHash('sha256').update(JSON.stringify(Object.fromEntries(Object.entries(row).filter(([key])=>!['version','hasReferences','category'].includes(key))))).digest('hex');
export function createProductMutations(poolProvider=getPool) {
  async function pool(){const p=await poolProvider();const name=(await p.request().query('SELECT DB_NAME() AS name')).recordset[0].name;
    if(name!=='QuanLyBanHangBI'&&!/^SalesBI_WarehouseTest_\d+$/.test(name))throw fail('PRODUCT_TARGET');return p;}
  async function get(id,tx=null){
    const request=tx?new sql.Request(tx):(await pool()).request();
    const row=(await request.input('id',sql.Int,id).query(`SELECT ${projection},n.TenNhomSanPham AS category FROM dbo.SanPham p ${tx?'WITH(UPDLOCK,HOLDLOCK)':''} JOIN dbo.NhomSanPham n ON n.MaNhomSanPham=p.MaNhomSanPham WHERE p.MaSanPham=@id`)).recordset[0];
    if(!row)throw fail('PRODUCT_NOT_FOUND');return {...row,version:version(row)};
  }
  async function usage(id,tx){const packs=(await new sql.Request(tx).query("SELECT CASE WHEN OBJECT_ID('dbo.QuyCachCapHang') IS NULL THEN 0 ELSE 1 END AS ready")).recordset[0].ready;
    return Boolean((await new sql.Request(tx).input('id',sql.Int,id).query(`SELECT CASE WHEN ${linked}${packs?' OR EXISTS(SELECT 1 FROM dbo.QuyCachCapHang WITH(HOLDLOCK) WHERE MaSanPham=@id)':''} THEN 1 ELSE 0 END AS linked`)).recordset[0].linked);}
  async function atomic(work){const tx=new sql.Transaction(await pool());await tx.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
    try{const result=await work(tx);await tx.commit();return result;}catch(e){await tx.rollback().catch(()=>{});if([2601,2627].includes(e.number))throw fail('PRODUCT_DUPLICATE');if(e.number===547)throw fail('PRODUCT_IN_USE');throw e;}}
  return {
    async getProduct(id){const row=await get(id);return row;},
    async saveProduct(id,data){return atomic(async tx=>{
      if(id!==null){const old=await get(id,tx);if(old.version!==data.version)throw fail('PRODUCT_VERSION');
        if(['sku','unit','capacity','pack','sourceReference'].some(key=>old[key]!==data[key])&&await usage(id,tx))throw fail('PRODUCT_IDENTITY');}
      const req=new sql.Request(tx).input('id',sql.Int,id).input('category',sql.Int,data.categoryId);
      if(!(await req.query('SELECT 1 FROM dbo.NhomSanPham WITH(HOLDLOCK) WHERE MaNhomSanPham=@category')).recordset.length)throw fail('PRODUCT_CATEGORY');
      const params={sku:[sql.VarChar(40),data.sku],name:[sql.NVarChar(200),data.name],brand:[sql.NVarChar(100),data.brand],unit:[sql.NVarChar(30),data.unit],
        capacity:[sql.NVarChar(100),data.capacity],pack:[sql.NVarChar(150),data.pack],reference:[sql.VarChar(40),data.sourceReference],url:[sql.NVarChar(1000),data.sourceUrl],note:[sql.NVarChar(1000),data.note],
        price:[sql.VarChar(40),data.price],active:[sql.Bit,data.active],reorder:[sql.Int,data.reorderLevel]};
      for(const [name,[type,value]] of Object.entries(params))req.input(name,type,value);
      const r=await req.query(id===null?`INSERT dbo.SanPham(MaHangHoa,TenSanPham,MaNhomSanPham,ThuongHieu,DonViTinh,DungTich,QuyCach,MaThamChieuNguon,NguonThamKhao,GhiChu,GiaBan,DangHoatDong,NguongNhapLai)
        OUTPUT inserted.MaSanPham AS id VALUES(@sku,@name,@category,@brand,@unit,@capacity,@pack,@reference,@url,@note,CONVERT(DECIMAL(18,2),@price),@active,@reorder)`:
        `UPDATE dbo.SanPham SET MaHangHoa=@sku,TenSanPham=@name,MaNhomSanPham=@category,ThuongHieu=@brand,DonViTinh=@unit,DungTich=@capacity,QuyCach=@pack,
        MaThamChieuNguon=@reference,NguonThamKhao=@url,GhiChu=@note,GiaBan=CONVERT(DECIMAL(18,2),@price),DangHoatDong=@active,NguongNhapLai=@reorder OUTPUT inserted.MaSanPham AS id WHERE MaSanPham=@id`);
      return r.recordset[0].id;
    });},
    async deleteProduct(id,expected){return atomic(async tx=>{const row=await get(id,tx);if(row.version!==expected)throw fail('PRODUCT_VERSION');if(await usage(id,tx))throw fail('PRODUCT_IN_USE');
      await new sql.Request(tx).input('id',sql.Int,id).query('DELETE dbo.SanPham WHERE MaSanPham=@id');});},
    async productStatus(id,active,expected){return atomic(async tx=>{const row=await get(id,tx);if(row.version!==expected)throw fail('PRODUCT_VERSION');
      await new sql.Request(tx).input('id',sql.Int,id).input('active',sql.Bit,active).query('UPDATE dbo.SanPham SET DangHoatDong=@active WHERE MaSanPham=@id');});},
  };
}
