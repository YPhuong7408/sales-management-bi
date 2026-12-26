import {applyVoucher} from '../vouchers/repository.js';
import sql from 'mssql';
import { getPool, getSalesHistoryPool } from '../config/db.js';
import { saleError, cents, money, version, ensureWrite, editable, lineAmount, discountPermission } from './domain.js';
const head=(enabled,history=false)=>`d.MaDonHangBan AS id,d.SoDonHang AS code,d.MaCuaHang AS storeId,c.TenCuaHang AS storeName,d.MaNhanVien AS employeeId,n.HoTen AS employeeName,
 ${enabled?`d.MaApDung AS voucherCode,d.IdMaGiam AS voucherId,CONVERT(varchar(40),d.TruocMa) AS beforeVoucher,
 CONVERT(varchar(40),d.GiamTheoMa) AS voucherDiscount,` : ''}${history?`d.KenhBan AS channel,d.PhuongThucThanhToan AS payment,CONVERT(varchar(40),d.GiamGiaToanDon) AS orderDiscount,`:''}d.MaKhachHang AS customerId,k.HoTen AS customerName,d.TrangThai AS status,CONVERT(VARCHAR(40),d.TongTien) AS total,d.NgayTao AS createdAt,d.NgayHoanTat AS completedAt`;
const joins=`JOIN dbo.CuaHang c ON c.MaCuaHang=d.MaCuaHang JOIN dbo.NhanVien n ON n.MaNhanVien=d.MaNhanVien LEFT JOIN dbo.KhachHang k ON k.MaKhachHang=d.MaKhachHang`;
export function createSalesRepository(poolProvider=getPool,historyProvider=getSalesHistoryPool) {
  // Keep ordinary POS available while the additive migration awaits deployment.
  const legacy=new WeakSet();
  async function pool(){
    const p=await poolProvider();
    const {name,ready}=(await p.request().query("SELECT DB_NAME() AS name, CASE WHEN COL_LENGTH('dbo.DonHangBan','MaApDung') IS NULL THEN 0 ELSE 1 END ready")).recordset[0];
    if(ready===0)legacy.add(p);else legacy.delete(p);
    if(name!=='QuanLyBanHangBI'&&!/^SalesBI_(Customers|Warehouse)Test_\d+$/.test(name))throw saleError('SALE_DB_TARGET');return p;}
  const request=tx=>tx?new sql.Request(tx):null;
  async function atomic(work){const p=await pool();const tx=new sql.Transaction(p);if(legacy.has(p))legacy.add(tx);await tx.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);try{const out=await work(tx);await tx.commit();return out;}catch(e){await tx.rollback().catch(()=>{});throw e;}}
  const scope=user=>{if(user.role==='Admin')return null;if(!Number.isSafeInteger(user.storeId)||user.storeId<1)throw saleError('SALE_FORBIDDEN');return user.storeId;};
  async function load(id,user,tx,history=false){
    const db=tx??await (history?historyProvider():pool()),enabled=!history&&!legacy.has(db);
    const req=tx?request(tx):db.request();
    const result=await req.input('id',sql.Int,id).input('scope',sql.Int,scope(user)).query(`SELECT ${head(enabled,history)} FROM dbo.DonHangBan d ${tx?'WITH(UPDLOCK,HOLDLOCK)':''} ${joins} WHERE d.MaDonHangBan=@id AND (@scope IS NULL OR d.MaCuaHang=@scope);
      SELECT s.MaSanPham AS productId,p.MaHangHoa AS sku,p.TenSanPham AS name,p.DonViTinh AS unit,s.SoLuong AS quantity,
       CONVERT(VARCHAR(40),s.DonGiaBan) AS price,CONVERT(VARCHAR(40),s.TienGiamGia-${enabled?'ISNULL(s.GiamTheoMa,0)':'0'}) AS discount,CONVERT(varchar(40),${enabled?'ISNULL(s.GiamTheoMa,0)':'0.00'}) AS voucherDiscount,CONVERT(VARCHAR(40),s.ThanhTien) AS total
      FROM dbo.ChiTietDonHangBan s JOIN dbo.SanPham p ON p.MaSanPham=s.MaSanPham JOIN dbo.DonHangBan d ON d.MaDonHangBan=s.MaDonHangBan
      WHERE s.MaDonHangBan=@id AND (@scope IS NULL OR d.MaCuaHang=@scope) ORDER BY s.MaSanPham;`);
    if(!result.recordsets[0].length)throw saleError('SALE_NOT_FOUND');
    const order=result.recordsets[0][0],items=result.recordsets[1];if(history)return {...order,items,simulation:true};return {...order,items,version:version(order,items)};
  }
  function branch(user,storeId){
    if(user.role!=='Admin'){if(storeId!=null&&storeId!==user.storeId)throw saleError('SALE_FORBIDDEN');if(!Number.isSafeInteger(user.storeId)||user.storeId<1)throw saleError('SALE_FORBIDDEN');return user.storeId;}
    if(!Number.isSafeInteger(storeId)||storeId<1)throw saleError('VALIDATION_ERROR');return storeId;
  }
  async function actor(tx,user,storeId,employeeId){
    const id=user.role==='Admin'?employeeId:user.employeeId;
    if(user.role!=='Admin'&&employeeId!=null&&employeeId!==user.employeeId)throw saleError('SALE_FORBIDDEN');
    if(!Number.isSafeInteger(id)||id<1)throw saleError('SELLER_REQUIRED');
    const ok=await request(tx).input('id',sql.Int,id).input('store',sql.Int,storeId).query(`SELECT n.MaNhanVien FROM dbo.NhanVien n JOIN dbo.CuaHang c ON c.MaCuaHang=n.MaCuaHang WHERE n.MaNhanVien=@id AND n.MaCuaHang=@store AND n.DangHoatDong=1 AND c.DangHoatDong=1;`);
    if(!ok.recordset.length)throw saleError('SELLER_REQUIRED');return id;
  }
  async function quoteItems(items,storeId,tx){
    const out=[];let total=0n,gross=0n,discount=0n;
    for(const item of [...items].sort((a,b)=>a.productId-b.productId)){
      const req=tx?request(tx):(await pool()).request();
      const result=await req.input('id',sql.Int,item.productId).input('store',sql.Int,storeId).query(`SELECT p.MaSanPham AS productId,p.MaHangHoa AS sku,p.TenSanPham AS name,p.DonViTinh AS unit,CONVERT(VARCHAR(40),p.GiaBan) AS price,p.DangHoatDong AS active,COALESCE(t.SoLuong,0) AS stock FROM dbo.SanPham p ${tx?'WITH(UPDLOCK,HOLDLOCK)':''} LEFT JOIN dbo.TonKho t ON t.MaSanPham=p.MaSanPham AND t.MaCuaHang=@store WHERE p.MaSanPham=@id;`);
      const p=result.recordset[0];if(!p||!p.active||!p.unit?.trim()||p.price===null)throw saleError('PRODUCT_NOT_READY');
      const amounts=lineAmount(p.price,item.quantity,item.discount);total+=cents(amounts.total);gross+=cents(amounts.gross);discount+=cents(amounts.discount);
      out.push({...p,quantity:item.quantity,...amounts});
    }
    return {items:out,total:money(total),gross:money(gross),discount:money(discount)};
  }
  const api={
    async options(user,storeId){
      const selected=user.role==='Admin'?(storeId??null):branch(user,storeId);
      const db=await pool();
      const offers=legacy.has(db)||!selected?'':`
        SELECT v.Ma AS code,v.Ten AS name,v.Loai AS type,CONVERT(varchar(40),v.GiaTri) AS [value],
          CONVERT(varchar(40),v.ToiThieu) AS minimum,CONVERT(varchar(40),v.MucTran) AS cap,v.MoiKhach AS perCustomer
        FROM dbo.MaGiamGia v
        WHERE v.HoatDong=1 AND v.BatDau<=SYSUTCDATETIME() AND v.KetThuc>SYSUTCDATETIME()
          AND v.GioiHan>(SELECT COUNT(*) FROM dbo.LuotDungMa WHERE IdMaGiam=v.Id)
        ORDER BY v.ToiThieu,v.Ma;`;
      const result=await db.request().input('scope',sql.Int,scope(user)).input('selected',sql.Int,selected).query(`SELECT MaCuaHang AS id,TenCuaHang AS name FROM dbo.CuaHang WHERE DangHoatDong=1 AND (@scope IS NULL OR MaCuaHang=@scope) ORDER BY TenCuaHang;
        SELECT MaNhanVien AS id,HoTen AS name,MaCuaHang AS storeId FROM dbo.NhanVien WHERE DangHoatDong=1 AND MaCuaHang=@selected ORDER BY HoTen;${offers}`);
      return {offers:result.recordsets[2]??[],stores:result.recordsets[0],employees:user.role==='Admin'?result.recordsets[1]:result.recordsets[1].filter(e=>e.id===user.employeeId)};
    },
    async list(user,{search,status,storeId,start,end,page,pageSize},history=false){
      const selected=storeId==null?scope(user):branch(user,storeId);
      const db=await (history?historyProvider():pool());
      const result=await db.request().input('store',sql.Int,selected).input('search',sql.NVarChar(200),search).input('status',sql.VarChar(15),status)
        .input('start',sql.DateTime2,start).input('end',sql.DateTime2,end).input('offset',sql.Int,(page-1)*pageSize).input('limit',sql.Int,pageSize).query(`SELECT ${head(!history&&!legacy.has(db),history)} FROM dbo.DonHangBan d ${joins}
         WHERE (@store IS NULL OR d.MaCuaHang=@store) AND (@search=N'' OR CHARINDEX(@search,d.SoDonHang)>0 OR CHARINDEX(@search,k.HoTen)>0)
         AND (@status='' OR d.TrangThai=@status) AND (@start IS NULL OR d.NgayTao>=@start) AND (@end IS NULL OR d.NgayTao<@end)
         ORDER BY d.MaDonHangBan DESC OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY OPTION (MAXDOP 1, MAX_GRANT_PERCENT=0.1);
         SELECT COUNT(*) AS total FROM dbo.DonHangBan d LEFT JOIN dbo.KhachHang k ON k.MaKhachHang=d.MaKhachHang
         WHERE (@store IS NULL OR d.MaCuaHang=@store) AND (@search=N'' OR CHARINDEX(@search,d.SoDonHang)>0 OR CHARINDEX(@search,k.HoTen)>0)
         AND (@status='' OR d.TrangThai=@status) AND (@start IS NULL OR d.NgayTao>=@start) AND (@end IS NULL OR d.NgayTao<@end);`);
      return {data:result.recordsets[0],pagination:{page,pageSize,total:result.recordsets[1][0].total}};
    },
    get:load,
    historyDetail:(id,user)=>load(id,user,null,true),
    async lots(user,id){
      await load(id,user);
      return (await (await pool()).request().input('id',sql.Int,id).input('scope',sql.Int,scope(user)).query(`
        SELECT m.MaSanPham AS productId,p.TenSanPham AS name,l.MaLoQuanLy AS lotCode,
        -m.SoLuongThayDoi AS quantity,d.DonViTinhSnapshot AS unit,
        CONVERT(VARCHAR(10),d.HanSuDung,23) AS expiry,h.SoPhieuNhap AS sourceDocument
        FROM dbo.LichSuBienDongKho m JOIN dbo.DonHangBan s ON s.MaDonHangBan=m.MaDonHangBan
        JOIN dbo.LoHang l ON l.MaLo=m.MaLo JOIN dbo.SanPham p ON p.MaSanPham=m.MaSanPham
        JOIN dbo.ChiTietPhieuNhap d ON d.MaChiTietPhieuNhap=l.MaChiTietPhieuNhap
        JOIN dbo.PhieuNhapHang h ON h.MaPhieuNhap=d.MaPhieuNhap
        WHERE s.MaDonHangBan=@id AND s.TrangThai='Completed' AND m.LoaiBienDong='SALE_OUT'
        AND (@scope IS NULL OR s.MaCuaHang=@scope) ORDER BY m.MaSanPham,m.MaLo`)).recordset;
    },
    async quote(user,body){const store=branch(user,body.storeId);const exists=await (await pool()).request().input('id',sql.Int,store).query('SELECT MaCuaHang FROM dbo.CuaHang WHERE MaCuaHang=@id AND DangHoatDong=1');if(!exists.recordset.length)throw saleError('SALE_FORBIDDEN');discountPermission(user,body.items);const db=await pool();
      if(body.voucherCode&&legacy.has(db))throw saleError('VOUCHER_PENDING');
      return applyVoucher(db.request(),await quoteItems(body.items,store),body);},
    async save(user,body,id=null){
      return atomic(async tx=>{
        const store=branch(user,body.storeId);let employeeId;
        let old;
        if(id!==null){old=await load(id,user,tx);ensureWrite(user,old);editable(old);if(old.version!==body.version)throw saleError('SALE_VERSION');if(old.storeId!==store||(body.employeeId!=null&&old.employeeId!==body.employeeId))throw saleError('SALE_FORBIDDEN');employeeId=await actor(tx,{...user,role:'Admin'},store,old.employeeId);}
        else{
          employeeId=await actor(tx,user,store,body.employeeId);
          const replay=await request(tx).input('code',sql.VarChar(30),`DH_${body.clientToken}`).query('SELECT MaDonHangBan AS id FROM dbo.DonHangBan WITH(UPDLOCK,HOLDLOCK) WHERE SoDonHang=@code');
          if(replay.recordset.length){const existing=await load(replay.recordset[0].id,user,tx);ensureWrite(user,existing);
            const same=(existing.voucherCode??null)===(body.voucherCode??null)&&existing.storeId===store&&existing.employeeId===employeeId&&existing.customerId===(body.customerId??null)&&existing.items.length===body.items.length&&body.items.every(i=>existing.items.some(p=>p.productId===i.productId&&p.quantity===i.quantity&&p.discount===(i.discount??'0.00')));
            if(!same)throw saleError('SALE_VERSION');return existing.id;}
        }
        if(body.voucherCode&&legacy.has(tx))throw saleError('VOUCHER_PENDING');
        if(body.customerId!=null){const customer=await request(tx).input('id',sql.Int,body.customerId).query('SELECT MaKhachHang FROM dbo.KhachHang WHERE MaKhachHang=@id');if(!customer.recordset.length)throw saleError('CUSTOMER_NOT_FOUND');}
        discountPermission(user,body.items,old?.items);
        const quote=await applyVoucher(request(tx),await quoteItems(body.items,store,tx),body,true);
        if(id===null){const r=await request(tx).input('code',sql.VarChar(30),`DH_${body.clientToken}`).input('store',sql.Int,store).input('employee',sql.Int,employeeId).input('customer',sql.Int,body.customerId??null)
          .query('DECLARE @new TABLE(id INT); INSERT dbo.DonHangBan(SoDonHang,MaCuaHang,MaNhanVien,MaKhachHang) OUTPUT inserted.MaDonHangBan INTO @new VALUES(@code,@store,@employee,@customer); SELECT id FROM @new;');id=r.recordset[0].id;}
        else{await request(tx).input('id',sql.Int,id).input('customer',sql.Int,body.customerId??null).query('UPDATE dbo.DonHangBan SET MaKhachHang=@customer WHERE MaDonHangBan=@id; DELETE dbo.ChiTietDonHangBan WHERE MaDonHangBan=@id;');}
        for(const line of quote.items){await request(tx).input('order',sql.Int,id).input('product',sql.Int,line.productId).input('quantity',sql.Int,line.quantity).input('price',sql.VarChar(40),line.price).input('discount',sql.VarChar(40),money(cents(line.discount)+cents(line.voucherDiscount??'0.00')))
          .input('share',sql.VarChar(40),line.voucherDiscount??null)
          .query(legacy.has(tx)?
            'INSERT dbo.ChiTietDonHangBan(MaDonHangBan,MaSanPham,SoLuong,DonGiaBan,TienGiamGia) VALUES(@order,@product,@quantity,CONVERT(DECIMAL(18,2),@price),CONVERT(DECIMAL(18,2),@discount))':
            'INSERT dbo.ChiTietDonHangBan(MaDonHangBan,MaSanPham,SoLuong,DonGiaBan,TienGiamGia,GiamTheoMa) VALUES(@order,@product,@quantity,CONVERT(DECIMAL(18,2),@price),CONVERT(DECIMAL(18,2),@discount),CONVERT(decimal(18,2),@share))');}
        await request(tx).input('id',sql.Int,id).input('total',sql.VarChar(40),quote.total)
          .input('vid',sql.Int,quote.voucherId??null).input('voucher',sql.VarChar(32),quote.voucherCode??null)
          .input('base',sql.VarChar(40),quote.beforeVoucher??null).input('cut',sql.VarChar(40),quote.voucherDiscount??null)
          .query(legacy.has(tx)?'UPDATE dbo.DonHangBan SET TongTien=CONVERT(DECIMAL(18,2),@total) WHERE MaDonHangBan=@id':
            'UPDATE dbo.DonHangBan SET IdMaGiam=@vid,MaApDung=@voucher,TruocMa=@base,GiamTheoMa=@cut,TongTien=CONVERT(DECIMAL(18,2),@total) WHERE MaDonHangBan=@id');
        return id;
      });
    },
    async action(user,id,expectedVersion,action){
      return atomic(async tx=>{
        const order=await load(id,user,tx);ensureWrite(user,order);editable(order);if(order.version!==expectedVersion)throw saleError('SALE_VERSION');
        if(action==='cancel'){await request(tx).input('id',sql.Int,id).query("UPDATE dbo.DonHangBan SET TrangThai='Cancelled' WHERE MaDonHangBan=@id");return;}
        await actor(tx,{...user,role:'Admin'},order.storeId,order.employeeId);
        const quote=await applyVoucher(request(tx),await quoteItems(order.items,order.storeId,tx),order,true);
        if(quote.total!==order.total||quote.items.some(p=>{const previous=order.items.find(i=>i.productId===p.productId);return previous.price!==p.price||previous.discount!==p.discount||previous.voucherDiscount!==(p.voucherDiscount??'0.00');}))throw saleError('PRICE_CHANGED');
        await request(tx).input('MaDonHangBan',sql.Int,id).execute('dbo.usp_HoanTatDonHangBan');
        if(order.voucherCode){
          await request(tx).input('id',sql.Int,id).query(`
            INSERT dbo.LuotDungMa(MaDonHangBan,IdMaGiam,MaKhachHang)
            SELECT MaDonHangBan,IdMaGiam,MaKhachHang FROM dbo.DonHangBan
            WHERE MaDonHangBan=@id AND TrangThai='Completed';
            IF @@ROWCOUNT<>1 THROW 53001,N'Không thể ghi nhận lượt dùng.',1;`);
        }
      });
    },
  };return api;
}
export const salesRepository=createSalesRepository();
