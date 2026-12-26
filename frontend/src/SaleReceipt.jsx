import React, {useEffect,useState} from 'react';
import {createPortal} from 'react-dom';
import {formatMoney} from './money.js';

export function receiptCsv(order) {
  const cell=value=>'"'+String(value??'').replace(/^(\s*[=+@\-]|[\t\r\n])/,"'$&").replaceAll('"','""')+'"';
  return '\ufeff'+[['Mã đơn','Chi nhánh','Khách hàng','Mã sản phẩm','Sản phẩm','Đơn vị','Số lượng','Đơn giá','Giảm dòng',...(order.voucherCode?['Mã giảm giá','Giảm theo mã']:[]),'Thành tiền'],
    ...order.items.map(i=>[order.code,order.storeName,order.customerName||'Khách lẻ',i.sku,i.name,i.unit,i.quantity,i.price,i.discount,...(order.voucherCode?[order.voucherCode,i.voucherDiscount]:[]),i.total])].map(row=>row.map(cell).join(',')).join('\r\n');
}
export function downloadReceipt(order) {
  const url=URL.createObjectURL(new Blob([receiptCsv(order)],{type:'text/csv;charset=utf-8'}));
  const a=document.createElement('a');a.href=url;a.download=`Don-ban-${order.id}.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export function SaleLotTrace({id}) {
  const [data,setData]=useState(null),[error,setError]=useState('');
  useEffect(()=>{const controller=new AbortController();setData(null);setError('');
    fetch(`/api/sales/${id}/lots`,{signal:controller.signal}).then(async r=>{const body=await r.json();if(!r.ok)throw Error(body.message||'Không tải được lô xuất.');setData(body.data);}).catch(e=>{if(e.name!=='AbortError')setError(e.message);});
    return ()=>controller.abort();
  },[id]);
  return <section><h4>Lô thực tế đã xuất</h4>{error?<p role="alert" className="auth-error">{error}</p>:data===null?<p>Đang tải lô…</p>:<div className="account-table"><table><thead><tr><th>Sản phẩm</th><th>Lô quản lý</th><th>Số lượng</th><th>Hạn dùng</th><th>Chứng từ nguồn gốc</th></tr></thead><tbody>{data.map((l,i)=><tr key={`${l.productId}-${l.lotCode}-${i}`}><td>{l.name}</td><td>{l.lotCode}</td><td>{l.quantity} {l.unit}</td><td>{l.expiry}</td><td>{l.sourceDocument}</td></tr>)}</tbody></table>{!data.length&&<p>Chưa có dữ liệu lô xuất được ghi nhận.</p>}</div>}</section>;
}
export default function SaleReceipt({order}) {
  if(order.status!=='Completed')return null;
  return createPortal(<section id="sale-receipt">
    <h1>PHIẾU BÁN HÀNG</h1><p>Hệ thống chuỗi cửa hàng · Chứng từ nội bộ, không phải hóa đơn điện tử thuế</p>
    <p>Số: {order.code} · Chi nhánh: {order.storeName}</p>
    <p>Hoàn tất: {new Date(order.completedAt).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'})}</p>
    <p>Người bán: {order.employeeName} · Khách hàng: {order.customerName||'Khách lẻ'}</p>
    <table><thead><tr><th>Sản phẩm</th><th>ĐVT</th><th>SL</th><th>Đơn giá</th><th>Giảm dòng</th><th>Thành tiền</th></tr></thead><tbody>{order.items.map(i=><tr key={i.productId}><td>{i.sku} · {i.name}</td><td>{i.unit}</td><td>{i.quantity}</td><td>{formatMoney(i.price)}</td><td>{formatMoney(i.discount)}{order.voucherCode&&<> + {formatMoney(i.voucherDiscount)} theo mã</>}</td><td>{formatMoney(i.total)}</td></tr>)}</tbody></table>
    {order.voucherCode&&<p>Trước mã {formatMoney(order.beforeVoucher)} · Mã {order.voucherCode} giảm {formatMoney(order.voucherDiscount)}</p>}
    <h2>Tổng thanh toán: {formatMoney(order.total)}</h2>
  </section>,document.body);
}
