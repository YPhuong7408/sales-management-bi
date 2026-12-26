import React, {useEffect, useState} from 'react';

const labels = {PURCHASE_IN:'Nhập kho tổng',SALE_OUT:'Bán hàng',TRANSFER_IN:'Nhận điều chuyển',TRANSFER_OUT:'Xuất điều chuyển',ADJUST_IN:'Điều chỉnh tăng',ADJUST_OUT:'Điều chỉnh giảm'};
export default function StockMovements({row,onClose}) {
  const [kind,setKind]=useState(''),[lotId,setLot]=useState(''),[page,setPage]=useState(1);
  const [lots,setLots]=useState([]),[result,setResult]=useState(null),[error,setError]=useState('');
  useEffect(()=>{
    const controller=new AbortController();
    fetch('/api/inventory/lots?'+new URLSearchParams({warehouseId:row.warehouseId,productId:row.productId}),{signal:controller.signal})
      .then(async r=>{const body=await r.json();if(!r.ok)throw Error(body.message||'Không tải được danh sách lô.');setLots(body.data);})
      .catch(e=>{if(e.name!=='AbortError')setError(e.message);});
    return ()=>controller.abort();
  },[row.warehouseId,row.productId]);
  useEffect(()=>{
    const controller=new AbortController();setResult(null);setError('');
    const query=new URLSearchParams({warehouseId:row.warehouseId,productId:row.productId,kind,page,pageSize:20,...(lotId?{lotId}:{})});
    fetch('/api/inventory/movements?'+query,{signal:controller.signal})
      .then(async r=>{const body=await r.json();if(!r.ok)throw Error(body.message||'Không tải được lịch sử kho.');setResult(body);})
      .catch(e=>{if(e.name!=='AbortError')setError(e.message);});
    return ()=>controller.abort();
  },[row.warehouseId,row.productId,kind,lotId,page]);
  return <section className="customer-detail" aria-label="Lịch sử nhập xuất kho">
    <h3>Lịch sử nhập – xuất · {row.name}</h3><p>{row.warehouseName} · Đơn vị: {row.unit||'Chưa có'}</p>
    <p>Chỉ hiển thị biến động đã ghi sổ tại kho này. Tồn sau là số dư của từng lô tại thời điểm ghi nhận; giữ chỗ và đang giao chưa làm thay đổi tồn ghi sổ.</p>
    <div className="account-form">
      <label>Loại biến động<select value={kind} onChange={e=>{setKind(e.target.value);setPage(1);}}><option value="">Tất cả</option>{Object.entries(labels).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
      <label>Lô hàng<select value={lotId} onChange={e=>{setLot(e.target.value);setPage(1);}}><option value="">Tất cả lô</option>{lots.map(lot=><option key={lot.id} value={lot.id}>{lot.code}</option>)}</select></label>
    </div>
    {error&&<p role="alert" className="auth-error">{error}</p>}
    {!result&&!error&&<p role="status">Đang tải lịch sử…</p>}
    {result&&<><div className="account-table"><table><thead><tr><th>Thời điểm Việt Nam</th><th>Nghiệp vụ / chứng từ</th><th>Lô hàng</th><th>Thay đổi</th><th>Tồn lô sau</th><th>Chứng từ nguồn gốc</th></tr></thead><tbody>{result.data.map(m=><tr key={m.id}>
      <td>{new Date(m.occurredAt).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'})}</td><td>{labels[m.kind]||m.kind}<br/>{m.documentCode||'—'}</td><td>{m.lotCode}</td><td>{m.quantity>0?'+':''}{m.quantity}</td><td>{m.lotBalance}</td><td>{m.sourceDocument}</td>
    </tr>)}</tbody></table>{!result.data.length&&<p>Chưa có biến động phù hợp.</p>}</div>
    <div className="warehouse-actions"><button disabled={page===1} onClick={()=>setPage(p=>p-1)}>Trước</button><span>Trang {page}</span><button disabled={!result.hasNext} onClick={()=>setPage(p=>p+1)}>Sau</button></div></>}
    <button onClick={onClose}>Đóng lịch sử</button>
  </section>;
}
