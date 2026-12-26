import express from 'express';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import { customerRepository } from './repository.js';
import { validateCustomer, positiveInt } from './validation.js';
import { decodeFile, readUpload, validateRows, signPreview, verifyPreview } from './import.js';
export function createCustomersRouter({ customerStore = customerRepository } = {}) {
  const router = express.Router();
  const admin = (req,res,next) => req.user.role === 'Admin' ? next() : res.status(403).json({error:'FORBIDDEN',message:'Chỉ Admin được sửa hoặc nhập hàng loạt khách hàng.'});
  function pagination(query) {
    const {page='1',pageSize='20'}=query;
    return positiveInt(page,1000000) && positiveInt(pageSize,100) ? {page:Number(page),pageSize:Number(pageSize)} : null;
  }
  router.get('/template', (_req,res,next) => res.download(fileURLToPath(new URL('../../assets/KhachHang_Mau.xlsx',import.meta.url)), 'KhachHang_Mau.xlsx', e => { if(e)next(e); }));
  router.post('/import/preview',admin,async(req,res,next)=>{
    try {
      const file=decodeFile(req.body), matrix=await readUpload(file);
      const rows=validateRows(matrix,await customerStore.existing());
      res.json({ticket:signPreview(file,req.user),rows,summary:{valid:rows.filter(r=>r.status==='valid').length,duplicates:rows.filter(r=>r.status==='duplicate').length,invalid:rows.filter(r=>r.status==='invalid').length}});
    }catch(e){next(e);}
  });
  router.post('/import/commit',admin,async(req,res,next)=>{
    try{
      const file=decodeFile(req.body);
      if(!verifyPreview(req.body.ticket,file,req.user))return res.status(409).json({error:'PREVIEW_EXPIRED',message:'File đã đổi hoặc xem trước hết hạn. Hãy xem trước lại.'});
      const mode=req.body.mode;
      if(!['skip','strict'].includes(mode))return res.status(400).json({error:'VALIDATION_ERROR',message:'Chọn chế độ nhập.'});
      const rows=validateRows(await readUpload(file),await customerStore.existing());
      if(mode==='strict'&&rows.some(r=>r.status!=='valid'))return res.status(409).json({error:'IMPORT_CONFLICT',message:'Có dòng lỗi/trùng; chưa nhập dòng nào.',rows});
      const results=await customerStore.importRows(rows,mode);
      res.json({rows:results,summary:{success:results.filter(r=>r.status==='success').length,skipped:results.filter(r=>r.status==='skipped').length,failed:results.filter(r=>r.status==='failed').length}});
    }catch(e){next(e);}
  });
  router.get('/',async(req,res,next)=>{
    const paging=pagination(req.query),search=req.query.search??'';
    if(!paging||typeof search!=='string'||search.length>200)return res.status(400).json({error:'VALIDATION_ERROR',message:'Tìm kiếm hoặc phân trang không hợp lệ.'});
    try{res.json(await customerStore.list({...paging,search:search.trim()}));}catch(e){next(e);}
  });
  router.post('/',async(req,res,next)=>{
    const body={...req.body};if(!body.code)body.code=`KH_${randomBytes(7).toString('hex').toUpperCase()}`;
    const {value,errors}=validateCustomer(body);
    if(errors.length)return res.status(400).json({error:'VALIDATION_ERROR',message:errors.join(' ')});
    try{const id=await customerStore.save(null,value);res.status(201).json({data:await customerStore.get(id)});}catch(e){next(e);}
  });
  router.use('/:id',(req,res,next)=>positiveInt(req.params.id)?next():res.status(400).json({error:'VALIDATION_ERROR',message:'Mã khách hàng không hợp lệ.'}));
  router.get('/:id/orders',async(req,res,next)=>{
    const paging=pagination(req.query);if(!paging)return res.status(400).json({error:'VALIDATION_ERROR'});
    try{res.json(await customerStore.orders(Number(req.params.id),req.user,paging));}catch(e){next(e);}
  });
  router.get('/:id',async(req,res,next)=>{try{res.json({data:await customerStore.get(Number(req.params.id))});}catch(e){next(e);}});
  router.patch('/:id',admin,async(req,res,next)=>{
    const {value,errors}=validateCustomer(req.body);
    if(errors.length)return res.status(400).json({error:'VALIDATION_ERROR',message:errors.join(' ')});
    try{const id=await customerStore.save(Number(req.params.id),value);res.json({data:await customerStore.get(id)});}catch(e){next(e);}
  });
  router.delete('/:id',(_req,res)=>res.status(405).json({error:'DELETE_DISABLED',message:'Giữ hồ sơ khách hàng để bảo toàn lịch sử; không hỗ trợ xóa.'}));
  router.use((e,_req,res,next)=>{
    const mapped={CUSTOMER_NOT_FOUND:[404,'Không tìm thấy khách hàng.'],CUSTOMER_DUPLICATE:[409,'Mã hoặc số điện thoại đã tồn tại.'],
      IMPORT_INVALID:[400,e.message],IMPORT_CONFLICT:[409,'Dữ liệu đã thay đổi khi nhập. Không ghi đè khách hàng cũ.'],
      CUSTOMER_HISTORY_FORBIDDEN:[403,'Chưa được phân công chi nhánh.'],CUSTOMER_DB_TARGET:[503,'Database không đúng cấu hình module khách hàng.']}[e.code];
    if(!mapped)return next(e);res.status(mapped[0]).json({error:e.code,message:mapped[1]});
  });
  return router;
}
