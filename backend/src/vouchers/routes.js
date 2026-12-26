import express from 'express';
import {list,save} from './repository.js';
import {fail} from './domain.js';

export const vouchers=express.Router();
vouchers.get('/',async(req,res)=>{
  const {search='',status='',type=''}=req.query;
  if(typeof search!=='string'||search.length>150||!['','percent','fixed'].includes(type)||
    !['','pending','active','expired','disabled','exhausted'].includes(status)) fail('Bộ lọc không hợp lệ.');
  const rows=await list();
  const summary={count:rows.length,active:0,expired:0,used:0};
  for(const r of rows){
    if(['active','expired'].includes(r.status)) summary[r.status]++;
    summary.used+=r.used;
  }
  res.json({summary,data:rows.filter(r=>(!type||r.type===type)&&(!status||r.status===status)&&
    (r.code+' '+r.name).toLowerCase().includes(search.trim().toLowerCase()))});
});
vouchers.post('/',async(req,res)=>res.status(201).json({data:await save(req.body)}));
vouchers.param('id',(req,res,next,value)=>{
  if(!/^[1-9]\d{0,9}$/.test(value)||Number(value)>2147483647) fail('ID không hợp lệ.');
  next();
});
vouchers.get('/:id',async(req,res)=>res.json({data:await list(Number(req.params.id))}));
vouchers.put('/:id',async(req,res)=>res.json({data:await save(req.body,Number(req.params.id))}));
vouchers.use((e,req,res,next)=>{
  if(e.number===208) return res.status(503).json({error:'VOUCHER_PENDING',message:'Chưa triển khai migration 030 cho mã giảm giá.'});
  if([2601,2627].includes(e.number)) return res.status(409).json({error:'DUPLICATE_CODE',message:'Mã đã tồn tại.'});
  if(e.code==='VOUCHER_ERROR') return res.status(e.status).json({error:e.code,message:e.message});
  next(e);
});
