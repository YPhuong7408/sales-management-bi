import { cents, money } from '../sales/domain.js';

export function fail(message,status=400){
  throw Object.assign(new Error(message),{code:'VOUCHER_ERROR',status});
}
export function normalizeCode(value){
  if(typeof value!=='string'||!/^[a-z0-9_-]{1,32}$/i.test(value.trim()))
    fail('Mã gồm 1–32 ký tự chữ, số, dấu gạch ngang hoặc gạch dưới.');
  return value.trim().toUpperCase();
}
export function validate(v){
  if(!v || typeof v.name!=='string'||!v.name.trim()||v.name.length>150||
    typeof v.description!=='string'||v.description.length>500||
    !['percent','fixed'].includes(v.type)||typeof v.active!=='boolean') fail('Thông tin chương trình không hợp lệ.');
  const amount=(s,zero=false)=>{
    if(typeof s!=='string'||!/^\d{1,16}(\.\d{1,2})?$/.test(s)) fail('Giá trị tiền hoặc tỷ lệ cần tối đa hai số lẻ.');
    const [a,b='']=s.split('.');
    const n=cents(a+'.'+b.padEnd(2,'0'));
    if(!zero&&!n) fail('Giá trị giảm và mức trần phải dương.');
    return money(n);
  };
  const value=amount(v.value);
  if(v.type==='percent'&&cents(value)>10000n) fail('Tỷ lệ không được vượt 100%.');
  const date=s=>{
    if(typeof s!=='string'||!/^[1-9]\d{3}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(s)||
      !Number.isFinite(Date.parse(s))||new Date(s).toISOString()!==s) fail('Thời gian không hợp lệ.');
    return new Date(s);
  };
  const start=date(v.start),end=date(v.end);
  if(end<=start) fail('Hạn dùng phải sau thời điểm bắt đầu.');
  for(const n of [v.limit,v.perCustomer??1])
    if(!Number.isInteger(n)||n<1||n>2147483647) fail('Giới hạn lượt dùng phải là số nguyên dương.');
  return {...v,code:normalizeCode(v.code),name:v.name.trim(),value,start,end,
    cap:v.cap==null?null:amount(v.cap),minimum:amount(v.minimum,true)};
}

export function priceVoucher(quote,v,customerId){
  if(!v) fail('Mã giảm giá không tồn tại.',404);
  if(!v.active) fail('Mã đã ngừng hoạt động.',409);
  if(v.now<v.start) fail('Chương trình chưa bắt đầu.',409);
  if(v.now>=v.end) fail('Mã đã hết hạn.',409);
  if(v.used>=v.limit) fail('Mã đã hết lượt sử dụng.',409);
  if(v.perCustomer&&!customerId) fail('Hãy chọn khách hàng để áp dụng mã này.');
  if(v.perCustomer&&v.customerUsed>=v.perCustomer) fail('Khách hàng đã hết lượt dùng mã.',409);
  const base=cents(quote.total);
  if(!base||base<cents(v.minimum)) fail('Tiền hàng sau giảm dòng chưa đạt mức tối thiểu hoặc bằng 0.');
  let cut=v.type==='percent'?(base*cents(v.value)+5000n)/10000n:cents(v.value);
  if(v.cap&&cut>cents(v.cap)) cut=cents(v.cap);
  if(cut>base) cut=base;
  if(!cut) fail('Số tiền giảm sau làm tròn bằng 0.');
  // Cumulative rounding keeps line allocations exact, including the final cent.
  let sum=0n,allocated=0n;
  const items=quote.items.map(line=>{
    sum+=cents(line.total);
    const next=(sum*cut+base/2n)/base;
    const share=next-allocated;
    allocated=next;
    return {...line,voucherDiscount:money(share),total:money(cents(line.total)-share)};
  });
  return {...quote,items,voucherId:v.id,voucherCode:v.code,beforeVoucher:quote.total,
    voucherDiscount:money(cut),total:money(base-cut)};
}
