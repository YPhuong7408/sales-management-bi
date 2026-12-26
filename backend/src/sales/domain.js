import { createHash } from 'node:crypto';
export const saleError = (code, message) => Object.assign(new Error(message ?? code), { code });
export function cents(price) {
  if(typeof price!=='string'||!/^\d{1,16}\.\d{2}$/.test(price))throw saleError('PRODUCT_NOT_READY');
  return BigInt(price.replace('.',''));
}
export function money(value) {
  if(value<0n||value>999999999999999999n)throw saleError('AMOUNT_OVERFLOW');
  return `${value/100n}.${String(value%100n).padStart(2,'0')}`;
}
export function lineAmount(price,quantity,discount='0.00') {
  if(typeof discount!=='string'||!/^\d{1,16}\.\d{2}$/.test(discount))throw saleError('VALIDATION_ERROR');
  const gross=cents(price)*BigInt(quantity), reduction=cents(discount);
  if(reduction>gross)throw saleError('DISCOUNT_INVALID');
  return {gross:money(gross),discount:money(reduction),total:money(gross-reduction)};
}
export function discountPermission(user,items,previous=[]) {
  if(user.role==='Admin'||user.role==='StoreManager')return;
  for(const item of items) {
    const old=previous.find(p=>p.productId===item.productId);
    if((item.discount??'0.00')!==(old?.discount??'0.00')||(old?.discount!=='0.00'&&old?.discount!=null&&old.quantity!==item.quantity))throw saleError('DISCOUNT_FORBIDDEN');
  }
  if(previous.some(old=>old.discount!=='0.00'&&!items.some(i=>i.productId===old.productId)))throw saleError('DISCOUNT_FORBIDDEN');
}
export function validateDraft(body, editing=false) {
  if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(k=>!['storeId','employeeId','customerId','items','voucherCode',editing?'version':'clientToken'].includes(k)))throw saleError('VALIDATION_ERROR');
  if(body.voucherCode!=null){
    if(typeof body.voucherCode!=='string'||!/^[a-z0-9_-]{1,32}$/i.test(body.voucherCode.trim()))throw saleError('VALIDATION_ERROR');
    body.voucherCode=body.voucherCode.trim().toUpperCase();
  }
  for(const key of ['storeId','employeeId','customerId'])if(body[key]!=null&&(!Number.isSafeInteger(body[key])||body[key]<1||body[key]>2147483647))throw saleError('VALIDATION_ERROR');
  if(!Array.isArray(body.items)||!body.items.length||body.items.length>50)throw saleError('VALIDATION_ERROR');
  const seen=new Set();
  for(const item of body.items){
    if(!item||Object.keys(item).some(k=>!['productId','quantity','discount'].includes(k))||!Number.isSafeInteger(item.productId)||item.productId<1||item.productId>2147483647||!Number.isSafeInteger(item.quantity)||item.quantity<1||item.quantity>1000000||seen.has(item.productId))throw saleError('VALIDATION_ERROR');
    if(item.discount!==undefined&&(typeof item.discount!=='string'||!/^\d{1,16}\.\d{2}$/.test(item.discount)))throw saleError('VALIDATION_ERROR');
    seen.add(item.productId);
  }
  if(editing?!/^[a-f0-9]{64}$/.test(body.version??''):!/^[a-f0-9]{24}$/.test(body.clientToken??''))throw saleError('VALIDATION_ERROR');
  return body;
}
export function version(order,items) {
  return createHash('sha256').update(JSON.stringify({id:order.id,storeId:order.storeId,employeeId:order.employeeId,customerId:order.customerId,status:order.status,voucher:order.voucherCode,amount:order.voucherDiscount,
    items:items.map(p=>[p.productId,p.quantity,p.price,p.discount]).sort((a,b)=>a[0]-b[0])})).digest('hex');
}
export function ensureWrite(user,order) {
  if(user.role!=='Admin'&&user.storeId!==order.storeId)throw saleError('SALE_NOT_FOUND');
  if(user.role==='Staff'&&user.employeeId!==order.employeeId)throw saleError('SALE_FORBIDDEN');
}
export const editable = order => {if(!['Draft','Processing'].includes(order.status))throw saleError('SALE_STATE');};
