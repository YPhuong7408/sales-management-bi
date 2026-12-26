export function formatMoney(value) {
  const [whole,fraction='00']=String(value??'0.00').split('.');
  return BigInt(whole).toLocaleString('vi-VN')+(fraction==='00'?'':','+fraction)+' đ';
}
