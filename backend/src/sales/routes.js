import express from 'express';
import { salesRepository } from './repository.js';
import { validateDraft, saleError } from './domain.js';
import { positiveInt } from '../customers/validation.js';
export function createSalesRouter({saleStore=salesRepository}={}) {
  const router=express.Router();
  const number=value=>value===undefined?null:positiveInt(value)?Number(value):(()=>{throw saleError('VALIDATION_ERROR');})();
  function localDate(value,end=false){
    if(value===undefined||value==='')return null;
    if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))throw saleError('VALIDATION_ERROR');
    const check=new Date(value+'T00:00:00Z');if(Number.isNaN(check.getTime())||check.toISOString().slice(0,10)!==value)throw saleError('VALIDATION_ERROR');
    const result=new Date(value+'T00:00:00+07:00');if(end)result.setTime(result.getTime()+86400000);return result;
  }
  router.get('/options',async(req,res,next)=>{try{res.json(await saleStore.options(req.user,number(req.query.storeId)));}catch(e){next(e);}});
  // Only expose the fixed, isolated demo source to local, authenticated sales users.
  router.use('/history',(req,res,next)=>{
    if(process.env.NODE_ENV==='production'||req.method!=='GET'||
      !['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress))return res.sendStatus(404);
    res.set('Cache-Control','private, no-store');
    next();
  });
  router.get('/history/:id',async(req,res)=>{
    if(!positiveInt(req.params.id))throw saleError('VALIDATION_ERROR');
    res.json({data:await saleStore.historyDetail(Number(req.params.id),req.user)});
  });
  router.get(['/','/history'],async(req,res,next)=>{
    const history=req.path.startsWith('/history');
    try{
      const {page='1',pageSize='20',search='',status=''}=req.query;
      if(!positiveInt(page,1000000)||!positiveInt(pageSize,100)||typeof search!=='string'||search.length>200||!(history?['','Completed','Returned','Cancelled']:['','Draft','Processing','Completed','Cancelled']).includes(status))throw saleError('VALIDATION_ERROR');
      const start=localDate(req.query.from),end=localDate(req.query.to,true);if(start&&end&&start>=end)throw saleError('VALIDATION_ERROR');
      res.json(await saleStore.list(req.user,{page:Number(page),pageSize:Number(pageSize),search:search.trim(),status,storeId:number(req.query.storeId),start,end},history));
    }catch(e){next(e);}
  });
  router.post('/quote',async(req,res,next)=>{try{const body=validateDraft(req.body,typeof req.body?.version==='string');res.json(await saleStore.quote(req.user,body));}catch(e){next(e);}});
  router.post('/',async(req,res,next)=>{try{const body=validateDraft(req.body);const id=await saleStore.save(req.user,body);res.status(201).json({data:await saleStore.get(id,req.user)});}catch(e){next(e);}});
  router.use('/:id',(req,res,next)=>positiveInt(req.params.id)?next():res.status(400).json({error:'VALIDATION_ERROR',message:'Mã đơn không hợp lệ.'}));
  router.get('/:id',async(req,res,next)=>{try{res.json({data:await saleStore.get(Number(req.params.id),req.user)});}catch(e){next(e);}});
  router.get('/:id/lots',async(req,res,next)=>{try{res.set('Cache-Control','no-store');res.json({data:await saleStore.lots(req.user,Number(req.params.id))});}catch(e){next(e);}});
  router.patch('/:id',async(req,res,next)=>{try{const body=validateDraft(req.body,true);const id=await saleStore.save(req.user,body,Number(req.params.id));res.json({data:await saleStore.get(id,req.user)});}catch(e){next(e);}});
  for(const action of ['complete','cancel'])router.post(`/:id/${action}`,async(req,res,next)=>{
    try{
      if(!req.body||Object.keys(req.body).some(k=>k!=='version')||typeof req.body.version!=='string'||!/^[a-f0-9]{64}$/.test(req.body.version))throw saleError('VALIDATION_ERROR');
      await saleStore.action(req.user,Number(req.params.id),req.body.version,action);res.json({data:await saleStore.get(Number(req.params.id),req.user)});
    }catch(e){next(e);}
  });
  router.use((e,_req,res,next)=>{
    if(e.code==='VOUCHER_ERROR') return res.status(e.status).json({error:e.code,message:e.message});
    const errors={VOUCHER_PENDING:[503,'Chưa triển khai migration 030 cho mã giảm giá.'],DISCOUNT_FORBIDDEN:[403,'Chỉ Admin/Quản lý được nhập hoặc thay đổi dòng đã giảm giá.'],DISCOUNT_INVALID:[400,'Giảm giá không được vượt tiền hàng của dòng.'],VALIDATION_ERROR:[400,'Thông tin đơn, số lượng hoặc bộ lọc không hợp lệ. Tối đa 50 sản phẩm, mỗi sản phẩm một dòng.'],
      SALE_NOT_FOUND:[404,'Không tìm thấy đơn trong phạm vi chi nhánh của bạn.'],SALE_FORBIDDEN:[403,'Bạn không có quyền thao tác chi nhánh/người bán này.'],
      SELLER_REQUIRED:[400,'Chọn nhân viên đang hoạt động tại chi nhánh. Nếu chưa có nhân sự, hãy cấp tài khoản tại Phân quyền trước.'],
      SALE_STATE:[409,'Chỉ thao tác đơn Nháp/Đang xử lý; không thể hoàn tất lại đơn đã hoàn thành hoặc hủy.'],
      SALE_VERSION:[409,'Đơn đã thay đổi. Tải lại chi tiết trước khi tiếp tục.'],PRODUCT_NOT_READY:[409,'Sản phẩm ngừng bán hoặc chưa có giá/đơn vị bán.'],
      PRICE_CHANGED:[409,'Giá hiện hành đã thay đổi. Mở sửa đơn, lấy giá lại rồi lưu trước khi hoàn tất.'],
      AMOUNT_OVERFLOW:[400,'Tổng tiền vượt giới hạn lưu trữ.'],CUSTOMER_NOT_FOUND:[400,'Khách hàng không tồn tại.'],SALE_DB_TARGET:[503,'Database không đúng đích module bán hàng.']};
    const sqlErrors={52001:[404,'Không tìm thấy đơn.'],52002:errors.SALE_STATE,52003:[400,'Đơn chưa có sản phẩm.'],52004:[409,'Tồn kho tại chi nhánh không đủ. Đơn chưa hoàn thành.'],
      54810:errors.PRODUCT_NOT_READY,54811:errors.PRODUCT_NOT_READY,1205:[409,'Có giao dịch đồng thời. Tải lại đơn và thử lại.']};
    const mapped=errors[e.code]??sqlErrors[e.number];if(!mapped)return next(e);
    res.status(mapped[0]).json({error:errors[e.code]?e.code:`SALE_SQL_${e.number}`,message:mapped[1]});
  });
  return router;
}
