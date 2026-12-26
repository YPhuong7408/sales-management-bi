import express from 'express';
import {stocktakeRepository} from './repository.js';
import {integer,text,token,version,warehouseError} from '../warehouse/domain.js';
export function createStocktakeRouter({stocktakeStore=stocktakeRepository}={}){
 const router=express.Router();const run=fn=>async(q,r,next)=>{r.set('Cache-Control','no-store');try{await fn(q,r);}catch(e){next(e);}};
 const only=(body,keys)=>{if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(k=>!keys.includes(k)))throw warehouseError();};
 router.get('/ready',run(async(_q,r)=>r.json({ready:await stocktakeStore.ready()})));
 router.get('/',run(async(q,r)=>{const result=await stocktakeStore.list(q.user,integer(q.query.page??1,1,1000000));r.json({...result,hasNext:result.data.length>20,data:result.data.slice(0,20)});}));
 router.get('/:id',run(async(q,r)=>r.json({data:await stocktakeStore.get(q.user,integer(q.params.id))})));
 router.post('/',run(async(q,r)=>{
  only(q.body,['warehouseId','employeeId','reason','key','items']);const b=q.body;
  if(!Array.isArray(b.items)||!b.items.length||b.items.length>100)throw warehouseError();const seen=new Set();
  const items=b.items.map(x=>{only(x,['lotId','quantity','bookStock']);if(!Number.isInteger(x.lotId)||!Number.isInteger(x.quantity)||!Number.isInteger(x.bookStock)||seen.has(x.lotId))throw warehouseError();seen.add(x.lotId);return {lotId:integer(x.lotId),quantity:integer(x.quantity,0),bookStock:integer(x.bookStock,0)};});
  const id=await stocktakeStore.action(q.user,'create',{warehouseId:integer(b.warehouseId),employeeId:b.employeeId==null?null:integer(b.employeeId),reason:text(b.reason,300,true),key:token(b.key),items});r.status(201).json({data:await stocktakeStore.get(q.user,id)});
 }));
 for(const action of ['approve','reject'])router.post(`/:id/${action}`,run(async(q,r)=>{
  if(!['Admin','StoreManager','WarehouseManager'].includes(q.user.role))throw warehouseError('WAREHOUSE_FORBIDDEN');only(q.body,['version','employeeId','reason']);version(q.body.version);
  const id=integer(q.params.id);await stocktakeStore.action(q.user,action,{version:q.body.version,employeeId:q.body.employeeId==null?null:integer(q.body.employeeId),reason:text(q.body.reason,300,true)},id);r.json({data:await stocktakeStore.get(q.user,id)});
 }));
 router.use((e,_q,r,next)=>{const errors={STOCKTAKE_NOT_READY:[503,'Kiểm kê đang chờ triển khai migration 026.'],WAREHOUSE_TARGET:[503,'Database không đúng đích.'],WAREHOUSE_NOT_FOUND:[404,'Không tìm thấy phiếu trong phạm vi của bạn.'],WAREHOUSE_FORBIDDEN:[403,'Không có quyền thao tác.'],WAREHOUSE_EMPLOYEE:[400,'Admin cần chọn nhân viên thực tế.'],WAREHOUSE_VALIDATION:[400,'Kiểm tra lô, số lượng, lý do, phiên bản và khóa tạo phiếu.']};const x=errors[e.code]??({55921:[400,'Dữ liệu kiểm kê không hợp lệ.'],55922:[403,'Sai phạm vi/quyền hoặc tự duyệt phiếu.'],55923:[404,'Không tìm thấy phiếu.'],55924:[409,'Phiếu hoặc tồn đã thay đổi, lượng đếm thấp hơn hàng đang giữ, hoặc yêu cầu gửi lại không khớp. Hãy kiểm đếm lại.'],55803:[403,'Tài khoản/địa điểm không hợp lệ.'],1205:[409,'Kho đang có thao tác đồng thời. Hãy thử lại.']}[e.number]);if(!x)return next(e);r.status(x[0]).json({error:e.code??'STOCKTAKE_SQL',message:x[1]});});return router;
}
