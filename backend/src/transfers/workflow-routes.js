import express from 'express';
import {workflowRepository} from './workflow-repository.js';
import {workflowError,workflowStages} from './workflow-policy.js';
import {integer,text,token,version} from '../warehouse/domain.js';
const actions=['updateShipping','submit','managerApprove','managerReject','claim','shortage','retry','reserve','pack','requestDispatch','approveDispatch','rejectDispatch','releaseForRecount','repack','dispatch','arrive','receive','discrepancy','proposeResolution','acceptResolution','cancel'];
const only=(obj,keys)=>{if(!obj||typeof obj!=='object'||Array.isArray(obj)||Object.keys(obj).some(k=>!keys.includes(k)))throw workflowError('WORKFLOW_VALIDATION');};
const actorId=body=>body.employeeId==null?null:integer(body.employeeId);
function items(value,lots=false,counting=false){if(!Array.isArray(value)||!value.length||value.length>(lots?500:50))throw workflowError('WORKFLOW_VALIDATION');const seen=new Set();return value.map(row=>{only(row,lots?['lotId','productId','quantity','damagedQuantity']:['productId','quantity','packId']);
 const strict=n=>{if(!Number.isInteger(n))throw workflowError('WORKFLOW_VALIDATION');return n;};
 const out={productId:integer(strict(row.productId)),quantity:integer(strict(row.quantity),lots||counting?0:1,1000000)};
 if(lots){out.lotId=integer(strict(row.lotId));out.damagedQuantity=integer(strict(row.damagedQuantity??0),0,out.quantity);}else if(row.packId!=null)out.packId=integer(strict(row.packId));
 const key=lots?out.lotId:out.productId;if(seen.has(key))throw workflowError('WORKFLOW_VALIDATION');seen.add(key);return out;});}
export function createWorkflowRouter({workflowStore=workflowRepository}={}){
 const router=express.Router(),run=fn=>async(req,res,next)=>{res.set('Cache-Control','no-store');try{await fn(req,res);}catch(e){next(e);}};
 const admin=(q,r,next)=>q.user.role==='Admin'?next():r.status(403).json({error:'WORKFLOW_FORBIDDEN',message:'Chỉ Admin được phân công hoặc cấu hình quy cách.'});
 router.use((q,r,next)=>{if(q.user.role!=='Admin'&&q.body?.employeeId!=null&&q.body.employeeId!==q.user.employeeId)return r.status(403).json({error:'WORKFLOW_FORBIDDEN',message:'Không được giả mạo nhân viên thực hiện.'});next();});
 router.get('/ready',run(async(_q,r)=>r.json({ready:await workflowStore.ready()})));
 router.get('/options',run(async(q,r)=>r.json(await workflowStore.options(q.user))));
 router.get('/requests',run(async(q,r)=>{if(!['',...workflowStages].includes(q.query.stage??''))throw workflowError('WORKFLOW_VALIDATION');r.json(await workflowStore.list(q.user,{stage:q.query.stage??'',page:integer(q.query.page??1,1,1000000)}));}));
 router.get('/requests/:id',run(async(q,r)=>r.json({data:await workflowStore.get(q.user,integer(q.params.id))})));
 const save=editing=>run(async(q,r)=>{only(q.body,['warehouseId','employeeId','reason','items','key',...(editing?['version']:[])]);const d={warehouseId:integer(q.body.warehouseId),employeeId:actorId(q.body),reason:text(q.body.reason,500,true),items:items(q.body.items),key:token(q.body.key),...(editing?{version:q.body.version}:{})};if(editing)version(d.version);const id=await workflowStore.save(q.user,d,editing?integer(q.params.id):null);r.status(editing?200:201).json({data:await workflowStore.get(q.user,id)});});
 router.post('/requests',save(false));router.patch('/requests/:id',save(true));
 router.post('/requests/:id/actions/:action',run(async(q,r)=>{if(!actions.includes(q.params.action))throw workflowError('WORKFLOW_VALIDATION');only(q.body,['key','version','employeeId','reason','payload']);version(q.body.version);const payload=q.body.payload??{};only(payload,['items','confirmed','packed','carrier','tracking']);
  for(const k of ['confirmed','packed'])if(payload[k]!==undefined&&typeof payload[k]!=='boolean')throw workflowError('WORKFLOW_VALIDATION');
  for(const [k,max] of [['carrier',150],['tracking',100]])if(payload[k]!==undefined)payload[k]=text(payload[k],max);
  if(payload.items!==undefined)payload.items=items(payload.items,['receive','discrepancy'].includes(q.params.action),true);
  const id=integer(q.params.id);await workflowStore.action(q.user,id,q.params.action,{key:token(q.body.key),version:q.body.version,employeeId:actorId(q.body),reason:text(q.body.reason??'',1000),payload});r.json({data:await workflowStore.get(q.user,id)});
 }));
 router.get('/notifications',run(async(q,r)=>r.json({data:await workflowStore.notifications(q.user)})));
 router.post('/notifications/:id/read',run(async(q,r)=>{await workflowStore.markRead(q.user,integer(q.params.id));r.json({success:true});}));
 router.put('/accounts/:id/location',admin,run(async(q,r)=>{only(q.body,['warehouseId']);await workflowStore.assign(q.user,integer(q.params.id),integer(q.body.warehouseId));r.json({success:true});}));
 router.get('/products/:id/packs',run(async(q,r)=>r.json({data:await workflowStore.packs(q.user,integer(q.params.id))})));
 for(const method of ['post','patch'])router[method](method==='post'?'/products/:id/packs':'/products/:id/packs/:pack',admin,run(async(q,r)=>{only(q.body,['code','name','factor','active',...(method==='patch'?['version']:[])]);if(typeof q.body.active!=='boolean'||!Number.isInteger(q.body.factor))throw workflowError('WORKFLOW_VALIDATION');if(method==='patch')version(q.body.version);
  const d={code:text(q.body.code,30,true),name:text(q.body.name,60,true),factor:integer(q.body.factor,1,1000000),active:q.body.active,...(q.body.version?{version:q.body.version}:{})};r.json({id:await workflowStore.savePack(q.user,integer(q.params.id),q.params.pack?integer(q.params.pack):null,d)});
 }));
 router.use((e,_q,r,next)=>{const map={WORKFLOW_NOT_READY:[503,'Quy trình hai cấp duyệt chưa được kích hoạt trên database này.'],WORKFLOW_TARGET:[503,'Database không đúng đích.'],WORKFLOW_EMPLOYEE:[400,'Admin cần chọn nhân viên thực tế thực hiện.'],WORKFLOW_FORBIDDEN:[403,'Bạn không có quyền thực hiện.'],WORKFLOW_NOT_FOUND:[404,'Không tìm thấy phiếu trong phạm vi được giao.'],WORKFLOW_VALIDATION:[400,'Kiểm tra số lượng, lý do, phiên bản và khóa thao tác.']};
  const x=map[e.code]??(e.code==='WAREHOUSE_VALIDATION'?[400,'Kiểm tra mã, phiên bản và khóa thao tác.']:null)??({55803:[403,'Vai trò hoặc địa điểm không được phép; không tự duyệt phiếu.'],55804:[400,'Kiểm đếm, lý do hoặc quy cách chưa hợp lệ.'],55806:[409,'Phiếu đã thay đổi hoặc chưa đủ điều kiện chuyển bước.'],55807:[404,'Không tìm thấy phiếu.'],55205:[409,'Khóa đã dùng với nội dung khác.'],55208:[409,'Không đủ tồn còn hạn để giữ đủ hàng.'],55209:[409,'Số lượng/lô thực nhận chưa khớp; hãy ghi nhận chênh lệch.'],1205:[409,'Có thao tác đồng thời. Vui lòng tải lại.'],55109:[409,'Kho đang được cập nhật. Vui lòng thử lại.'],2627:[409,'Bản ghi đã tồn tại.'],2601:[409,'Bản ghi đã tồn tại.']}[e.number]);if(!x)return next(e);r.status(x[0]).json({error:e.code??'WORKFLOW_SQL',message:x[1]});});return router;
}
