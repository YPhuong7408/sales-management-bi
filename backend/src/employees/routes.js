import express from 'express';
import { hrError } from './domain.js';
import { employeeRepository } from './repository.js';

const validVersion=v=>typeof v==='string'&&/^[a-f0-9]{16}$/i.test(v);
export function profileData(body,id) {
  const {name,birthDate,hireDate,phone,nationalId,version,demo=false}=body??{};
  const today=new Date(Date.now()+7*3600000).toISOString().slice(0,10);
  const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&v>='1900-01-01'&&v<=today&&
    Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
  if(typeof name!=='string'||!name.trim()||name.trim().length>120||!date(birthDate)||!date(hireDate)||birthDate>=hireDate||
    (phone!=null&&phone!==''&&(typeof phone!=='string'||!/^\+?\d{9,15}$/.test(phone)))||
    typeof nationalId!=='string'||!/^\d{12}$/.test(nationalId)||typeof demo!=='boolean'||
    (nationalId.startsWith('000')&&!demo)||(id&&!validVersion(version))) throw hrError();
  return {name:name.trim(),phone:phone||null,birthDate,hireDate,nationalId,version:id?version:null,demo};
}

export function createEmployeeRouter({ employeeStore = employeeRepository } = {}) {
  const router = express.Router();
  router.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  router.get('/', async (req, res, next) => {
    try { res.json({ data: await employeeStore.employees(req.user) }); }
    catch (error) { next(error); }
  });

  const run=fn=>async(req,res,next)=>{
    try {
      if(req.user.role!=='Admin')return res.status(403).json({message:'Chỉ Admin được quản lý hồ sơ.'});
      const id=req.params.id===undefined?null:Number(req.params.id);
      if(id!==null && (!Number.isSafeInteger(id)||id<1||id>2147483647)) throw hrError();
      await fn(req,res,id);
    } catch(error){next(error);}
  };
  router.get('/:id',run(async(req,res,id)=>res.json(await employeeStore.profile(req.user,id))));
  const save=run(async(req,res,id)=>{
    const data=profileData(req.body,id);
    res.status(id?200:201).json({id:await employeeStore.saveProfile(req.user,id,data)});
  });
  router.post('/',save);
  router.put('/:id',save);
  router.patch('/:id/status',run(async(req,res,id)=>{
    const {active,version}=req.body??{};
    if(typeof active!=='boolean'||!validVersion(version))throw hrError();
    await employeeStore.setEmployment(req.user,id,active,version);
    res.json({id,active});
  }));
  router.use((err,req,res,next)=>{
    const problem={
      HR_VALIDATION:[400,'Kiểm tra họ tên, ngày sinh, ngày vào làm, số điện thoại và CCCD 12 chữ số.'],
      HR_CONFLICT:[409,'Hồ sơ đã thay đổi. Hãy tải lại danh sách.'],
      HR_DUPLICATE:[409,'CCCD đã có trong hồ sơ khác.'],
      HR_NOT_FOUND:[404,'Không tìm thấy nhân viên.'],
      HR_PROTECTED:[403,'Không thể ngừng hồ sơ quản trị viên hoặc chính bạn.'],
      HR_PENDING:[409,'Cần xử lý xong yêu cầu cấp hàng đang phụ trách.']
    }[err.code];
    if(!problem)return next(err);
    res.status(problem[0]).json({error:err.code,message:problem[1]});
  });
  return router;
}
