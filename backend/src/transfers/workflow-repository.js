import sql from 'mssql';
import {getPool} from '../config/db.js';
import {canReadWorkflow,transitionWorkflow,workflowError} from './workflow-policy.js';
const ver=field=>`LOWER(CONVERT(VARCHAR(16),CONVERT(VARBINARY(8),${field}),2))`;
export function createWorkflowRepository(provider=getPool){
 async function pool(){const p=await provider();const r=(await p.request().query("SELECT DB_NAME() AS name,CASE WHEN OBJECT_ID('dbo.usp_PhanCongDiaDiemV2') IS NULL THEN 0 ELSE 1 END AS ready")).recordset[0];if(r.name!=='QuanLyBanHangBI'&&!/^SalesBI_WarehouseTest_\d+$/.test(r.name))throw workflowError('WORKFLOW_TARGET');if(!r.ready)throw workflowError('WORKFLOW_NOT_READY');return p;}
 async function actor(user){
  if(user.localAdmin&&user.role==='Admin')return {...user,accountId:null};
  const row=(await(await pool()).request().input('id',sql.Int,user.id).query(`SELECT a.MaTaiKhoan AS accountId,n.MaNhanVien AS employeeId,v.KyHieuVaiTro AS role,
   CASE WHEN pc.MaKho IS NOT NULL THEN 'Central' ELSE 'Branch' END AS location,COALESCE(pc.MaKho,k.MaKho) AS warehouseId,
   CONVERT(BIT,CASE WHEN v.KyHieuVaiTro='StoreManager' OR EXISTS(SELECT 1 FROM dbo.QuyenKho q WHERE q.MaTaiKhoan=a.MaTaiKhoan AND q.MaKho=k.MaKho AND q.HanhDong='Receive') THEN 1 ELSE 0 END) AS canReceive
   FROM dbo.TaiKhoan a JOIN dbo.NhanVien n ON n.MaNhanVien=a.MaNhanVien JOIN dbo.VaiTro v ON v.MaVaiTro=a.MaVaiTro
   LEFT JOIN dbo.PhanCongKhoTong pc ON pc.MaTaiKhoan=a.MaTaiKhoan AND pc.DangHoatDong=1 LEFT JOIN dbo.Kho k ON k.MaCuaHang=n.MaCuaHang AND k.DangHoatDong=1
   WHERE a.MaTaiKhoan=@id AND a.DangHoatDong=1 AND n.DangHoatDong=1`)).recordset[0];if(!row)throw workflowError('WORKFLOW_FORBIDDEN');return row;
 }
 function identity(req,user,employee){if(user.role!=='Admin'&&employee!=null&&employee!==user.employeeId)throw workflowError('WORKFLOW_FORBIDDEN');
  const id=user.role==='Admin'?employee:user.employeeId;if(!Number.isSafeInteger(id)||id<1)throw workflowError('WORKFLOW_EMPLOYEE');return req.input('MaNhanVien',sql.Int,id).input('MaTaiKhoan',sql.Int,user.id??null).input('AdminCucBo',sql.Bit,user.localAdmin===true&&user.role==='Admin');}
 async function base(id){return(await(await pool()).request().input('id',sql.Int,id).query(`SELECT w.MaYeuCau AS id,y.SoYeuCau AS code,w.TrangThai AS stage,y.MaNhanVien AS creatorEmployeeId,n.HoTen AS employeeName,
   y.MaKhoDich AS destinationId,k.TenKho AS warehouseName,(SELECT MaKho FROM dbo.Kho WHERE LoaiKho='Central') AS sourceId,
   w.MaTaiKhoanKhoXuLy AS assignedAccountId,w.LyDoBoSung AS reason,w.MaPhieuChuyen AS transferId,c.SoPhieuChuyen AS transferCode,
   CASE WHEN EXISTS(SELECT 1 FROM dbo.PhanBoLoChuyen p WHERE p.MaYeuCau=w.MaYeuCau)
     THEN CONVERT(VARCHAR(40),COALESCE((SELECT SUM(CONVERT(DECIMAL(18,2),p.SoLuong)*d.DonGiaNhap) FROM dbo.PhanBoLoChuyen p JOIN dbo.LoHang l ON l.MaLo=p.MaLo JOIN dbo.ChiTietPhieuNhap d ON d.MaChiTietPhieuNhap=l.MaChiTietPhieuNhap WHERE p.MaYeuCau=w.MaYeuCau),0))
     ELSE NULL END AS totalValue,
   ${ver('w.PhienBan')} AS version,
   CONVERT(BIT,CASE WHEN EXISTS(SELECT 1 FROM dbo.SuKienCapHang e WHERE e.MaYeuCau=w.MaYeuCau AND e.HanhDong='managerApprove') THEN 1 ELSE 0 END) AS managerApproved,
   CONVERT(BIT,CASE WHEN w.NoiDungDoiSoat IS NULL THEN 0 ELSE 1 END) AS resolutionProposed
   FROM dbo.QuyTrinhCapHang w JOIN dbo.YeuCauCapHang y ON y.MaYeuCau=w.MaYeuCau JOIN dbo.Kho k ON k.MaKho=y.MaKhoDich JOIN dbo.NhanVien n ON n.MaNhanVien=y.MaNhanVien
   LEFT JOIN dbo.PhieuChuyenKho c ON c.MaPhieuChuyen=w.MaPhieuChuyen WHERE w.MaYeuCau=@id`)).recordset[0];}
 const api={
  async ready(){const p=await provider();return Boolean((await p.request().query("SELECT CASE WHEN OBJECT_ID('dbo.usp_PhanCongDiaDiemV2') IS NULL THEN 0 ELSE 1 END AS ready")).recordset[0].ready);},
  async options(user){const a=await actor(user),p=await pool();const r=await p.request().input('admin',sql.Bit,a.role==='Admin').input('warehouse',sql.Int,a.warehouseId??null).query(`SELECT MaKho AS id,TenKho AS name,LoaiKho AS type FROM dbo.Kho WHERE DangHoatDong=1 AND (@admin=1 OR MaKho=@warehouse);
   SELECT n.MaNhanVien AS id,n.HoTen AS name,n.MaCuaHang AS storeId FROM dbo.NhanVien n WHERE @admin=1 AND DangHoatDong=1;
   SELECT t.MaTaiKhoan AS id,n.HoTen AS name,v.KyHieuVaiTro AS role,COALESCE(pc.MaKho,k.MaKho) AS warehouseId FROM dbo.TaiKhoan t JOIN dbo.NhanVien n ON n.MaNhanVien=t.MaNhanVien JOIN dbo.VaiTro v ON v.MaVaiTro=t.MaVaiTro LEFT JOIN dbo.PhanCongKhoTong pc ON pc.MaTaiKhoan=t.MaTaiKhoan AND pc.DangHoatDong=1 LEFT JOIN dbo.Kho k ON k.MaCuaHang=n.MaCuaHang WHERE @admin=1 AND t.DangHoatDong=1 AND v.KyHieuVaiTro<>'Admin'`);
   return {actor:a,warehouses:r.recordsets[0],employees:r.recordsets[1],accounts:r.recordsets[2]};},
  async list(user,{stage='',page=1}){const a=await actor(user);const r=(await(await pool()).request().input('admin',sql.Bit,a.role==='Admin').input('central',sql.Bit,a.location==='Central').input('manager',sql.Bit,a.role==='WarehouseManager')
   .input('warehouse',sql.Int,a.warehouseId??null).input('account',sql.Int,a.accountId??null).input('stage',sql.VarChar(30),stage).input('offset',sql.Int,(page-1)*20).query(`SELECT w.MaYeuCau AS id,y.SoYeuCau AS code,w.TrangThai AS stage,k.TenKho AS warehouseName,n.HoTen AS employeeName,w.NgayCapNhat AS updatedAt,
   c.SoPhieuChuyen AS transferCode,CASE WHEN EXISTS(SELECT 1 FROM dbo.PhanBoLoChuyen p WHERE p.MaYeuCau=w.MaYeuCau) THEN CONVERT(VARCHAR(40),COALESCE((SELECT SUM(CONVERT(DECIMAL(18,2),p.SoLuong)*d.DonGiaNhap) FROM dbo.PhanBoLoChuyen p JOIN dbo.LoHang l ON l.MaLo=p.MaLo JOIN dbo.ChiTietPhieuNhap d ON d.MaChiTietPhieuNhap=l.MaChiTietPhieuNhap WHERE p.MaYeuCau=w.MaYeuCau),0)) ELSE NULL END AS totalValue
   FROM dbo.QuyTrinhCapHang w JOIN dbo.YeuCauCapHang y ON y.MaYeuCau=w.MaYeuCau JOIN dbo.Kho k ON k.MaKho=y.MaKhoDich JOIN dbo.NhanVien n ON n.MaNhanVien=y.MaNhanVien LEFT JOIN dbo.PhieuChuyenKho c ON c.MaPhieuChuyen=w.MaPhieuChuyen
   WHERE (@stage='' OR w.TrangThai=@stage) AND (@admin=1 OR (@central=0 AND y.MaKhoDich=@warehouse) OR (@central=1 AND EXISTS(SELECT 1 FROM dbo.SuKienCapHang e WHERE e.MaYeuCau=w.MaYeuCau AND e.HanhDong='managerApprove') AND (@manager=1 OR w.MaTaiKhoanKhoXuLy=@account OR (w.TrangThai='ManagerApproved' AND w.MaTaiKhoanKhoXuLy IS NULL)))) ORDER BY w.MaYeuCau DESC OFFSET @offset ROWS FETCH NEXT 21 ROWS ONLY`)).recordset;
   return {data:r.slice(0,20),page,hasNext:r.length>20};},
  async get(user,id){const a=await actor(user),d=await base(id);if(!d||!canReadWorkflow(a,d))throw workflowError('WORKFLOW_NOT_FOUND');
   const r=await(await pool()).request().input('id',sql.Int,id).input('source',sql.Int,d.sourceId).input('dest',sql.Int,d.destinationId).query(`SELECT q.MaSanPham AS productId,p.MaHangHoa AS sku,p.TenSanPham AS name,q.SoLuong AS quantity,q.DonViTinh AS unit,q.MaQuyCach AS packId,q.SoLuongQuyCach AS packQuantity,q.TenQuyCachSnapshot AS packName,
    t.TonGhiSo AS branchOnHand,s.TonGhiSo AS onHand,s.GiuCho AS reserved,s.KhaDung AS available FROM dbo.ChiTietYeuCauCapHang q JOIN dbo.SanPham p ON p.MaSanPham=q.MaSanPham LEFT JOIN dbo.vw_TonKhoTheoKho t ON t.MaKho=@dest AND t.MaSanPham=q.MaSanPham LEFT JOIN dbo.vw_TonKhoTheoKho s ON s.MaKho=@source AND s.MaSanPham=q.MaSanPham WHERE q.MaYeuCau=@id;
    SELECT e.ThuTu AS sequence,e.HanhDong AS action,e.TrangThaiSau AS stage,e.HoTenSnapshot AS name,e.NoiDung AS note,e.ThoiDiemUTC AS at FROM dbo.SuKienCapHang e WHERE e.MaYeuCau=@id ORDER BY e.ThuTu;
    SELECT p.MaLo AS lotId,p.MaSanPham AS productId,l.MaLoQuanLy AS code,p.SoLuong AS quantity,d.HanSuDung AS expiry,CONVERT(VARCHAR(40),d.DonGiaNhap) AS unitCost,CONVERT(VARCHAR(40),CONVERT(DECIMAL(18,2),p.SoLuong)*d.DonGiaNhap) AS lineTotal FROM dbo.PhanBoLoChuyen p JOIN dbo.LoHang l ON l.MaLo=p.MaLo JOIN dbo.ChiTietPhieuNhap d ON d.MaChiTietPhieuNhap=l.MaChiTietPhieuNhap WHERE p.MaYeuCau=@id;
    SELECT DonViVanChuyen AS carrier,MaVanDon AS tracking,BanGiaoLucUTC AS dispatchedAt,DenChiNhanhLucUTC AS arrivedAt FROM dbo.VanChuyenCapHang WHERE MaYeuCau=@id`);
   const evidence={reason:'preview',confirmed:true,countMatches:true,availableValidatedUnderLock:true,packed:true,packingVerified:true,hasOpenIncident:false,centralResolutionRecorded:true,branchManagerAccepted:true};
   const actions=['submit','managerApprove','managerReject','claim','shortage','retry','reserve','pack','requestDispatch','approveDispatch','rejectDispatch','releaseForRecount','repack','dispatch','arrive','receive','discrepancy','cancel'].filter(action=>{try{transitionWorkflow(a,d,action,evidence);return true;}catch{return false;}});
   if(['DispatchApproved','InTransit','PendingBranchReceipt'].includes(d.stage)&&(a.role==='Admin'||(a.role==='WarehouseManager'&&a.location==='Central')))actions.push('updateShipping');
   if(d.stage==='Discrepancy'&&(a.role==='Admin'||(a.role==='WarehouseManager'&&a.location==='Central')))actions.push('proposeResolution');
   if(d.stage==='Discrepancy'&&d.resolutionProposed&&(a.role==='Admin'||(a.role==='StoreManager'&&a.location==='Branch')))actions.push('acceptResolution');
   return {...d,items:r.recordsets[0].map(row=>a.location==='Branch'&&a.role!=='Admin'?{...row,onHand:undefined,reserved:undefined,available:undefined}:row),timeline:r.recordsets[1],lots:r.recordsets[2],shipping:r.recordsets[3][0]??null,actions};},
  async save(user,data,id=null){const req=identity((await pool()).request(),user,data.employeeId).input('MaKhoDich',sql.Int,data.warehouseId).input('DuLieu',sql.NVarChar(sql.MAX),JSON.stringify(data.items)).input('GhiChu',sql.NVarChar(500),data.reason).input('Khoa',sql.VarChar(24),data.key).input('MaYeuCau',sql.Int,id).input('PhienBan',sql.VarBinary(8),data.version?Buffer.from(data.version,'hex'):null);
   return(await req.execute('dbo.usp_LuuYeuCauCapHangV2')).recordset[0].id;},
  async action(user,id,action,data){await api.get(user,id);await identity((await pool()).request(),user,data.employeeId).input('MaYeuCau',sql.Int,id).input('HanhDong',sql.VarChar(20),action).input('PhienBan',sql.VarBinary(8),Buffer.from(data.version,'hex')).input('Khoa',sql.VarChar(24),data.key).input('DuLieu',sql.NVarChar(sql.MAX),JSON.stringify(data.payload??{})).input('LyDo',sql.NVarChar(1000),data.reason??'').execute('dbo.usp_ThaoTacCapHangV2');},
  async notifications(user){const a=await actor(user);if(!a.accountId)return [];const rows=(await(await pool()).request().input('id',sql.Int,a.accountId).query('SELECT TOP(100) t.MaThongBao AS id,t.NoiDung AS message,t.DaDocLuc AS readAt,t.NgayTao AS createdAt,e.MaYeuCau AS requestId FROM dbo.ThongBaoCapHang t JOIN dbo.SuKienCapHang e ON e.MaSuKien=t.MaSuKien WHERE t.MaTaiKhoan=@id ORDER BY t.MaThongBao DESC')).recordset;const visible=[];for(const r of rows){const d=await base(r.requestId);if(d&&canReadWorkflow(a,d))visible.push(r);}return visible;},
  async markRead(user,id){const rows=await api.notifications(user);if(!rows.some(r=>r.id===id||Number(r.id)===id))throw workflowError('WORKFLOW_NOT_FOUND');await(await pool()).request().input('Id',sql.BigInt,id).input('Account',sql.Int,user.id).execute('dbo.usp_DocThongBaoCapHangV2');},
  async assign(user,target,warehouse){if(user.role!=='Admin')throw workflowError('WORKFLOW_FORBIDDEN');await(await pool()).request().input('Target',sql.Int,target).input('Warehouse',sql.Int,warehouse).input('Account',sql.Int,user.id??null).input('Local',sql.Bit,user.localAdmin===true).execute('dbo.usp_PhanCongDiaDiemV2');},
  async packs(user,product){return(await(await pool()).request().input('id',sql.Int,product).query(`SELECT MaQuyCach AS id,KyHieuQuyCach AS code,TenQuyCach AS name,HeSoQuyDoi AS factor,DangHoatDong AS active,${ver('PhienBan')} AS version FROM dbo.QuyCachCapHang WHERE MaSanPham=@id`)).recordset;},
  async savePack(user,product,id,d){if(user.role!=='Admin')throw workflowError('WORKFLOW_FORBIDDEN');return(await(await pool()).request().input('Product',sql.Int,product).input('Id',sql.Int,id).input('Code',sql.VarChar(30),d.code).input('Name',sql.NVarChar(60),d.name).input('Factor',sql.Int,d.factor).input('Active',sql.Bit,d.active).input('Version',sql.VarBinary(8),d.version?Buffer.from(d.version,'hex'):null).input('Account',sql.Int,user.id??null).input('Local',sql.Bit,user.localAdmin===true).execute('dbo.usp_QuyCachCapHangV2')).recordset[0].id;},
 };return api;
}
export const workflowRepository=createWorkflowRepository();
