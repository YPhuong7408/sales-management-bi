import React, { useEffect, useState } from 'react';
export async function customerApi(path = '', options = {}) {
  const response = await fetch(`/api/customers${path}`, { ...options, headers: { 'Content-Type': 'application/json', ...options.headers } });
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || 'Không thể xử lý yêu cầu khách hàng.');
  return data;
}
export function CustomerForm({ customer, onSaved, onCancel }) {
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  async function save(event) {
    event.preventDefault();setBusy(true);setError('');
    const values=Object.fromEntries(new FormData(event.currentTarget));
    try { const result=await customerApi(customer?.id?`/${customer.id}`:'',{method:customer?.id?'PATCH':'POST',body:JSON.stringify(values)});onSaved(result.data); }
    catch(e){setError(e.message);}finally{setBusy(false);}
  }
  return <form className="account-form" onSubmit={save}>
    <label>Mã khách hàng{!customer?.id && ' (để trống để tự sinh)'}<input name="code" defaultValue={customer?.code??''} maxLength={20} pattern="[A-Za-z0-9_-]+" required={Boolean(customer?.id)} disabled={busy}/></label>
    <label>Họ tên<input name="name" defaultValue={customer?.name??''} maxLength={120} required disabled={busy}/></label>
    <label>Số điện thoại<input name="phone" type="tel" defaultValue={customer?.phone??''} maxLength={40} disabled={busy}/></label>
    <label>Email<input name="email" type="email" defaultValue={customer?.email??''} maxLength={120} disabled={busy}/></label>
    <label>Địa chỉ<input name="address" defaultValue={customer?.address??''} maxLength={255} disabled={busy}/></label>
    {error&&<p className="auth-error" role="alert">{error}</p>}
    <button type="submit" disabled={busy}>{busy?'Đang lưu...':'Lưu khách hàng'}</button><button type="button" disabled={busy} onClick={onCancel}>Hủy</button>
  </form>;
}
function downloadErrors(rows) {
  const quote=v=>{let text=typeof v==='string'?v:typeof v==='number'?String(v):v==null?'':JSON.stringify(v);if(/^[\s]*[=+@-]/.test(text))text="'"+text;return '"'+text.replaceAll('"','""')+'"';};
  const values=[['DongNguon','KyHieuKhachHang','HoTen','SoDienThoai','ThuDienTu','DiaChi','Loi'],...rows.filter(r=>r.errors?.length).map(r=>[r.row,r.raw?.code,r.raw?.name,r.raw?.phone,r.raw?.email,r.raw?.address,r.errors.join(' ')])];
  const url=URL.createObjectURL(new Blob(['\uFEFF'+values.map(r=>r.map(quote).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
  const link=document.createElement('a');link.href=url;link.download='KhachHang_DongLoi.csv';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function CustomerImport({ onImported }) {
  const [file,setFile]=useState(null),[preview,setPreview]=useState(null),[result,setResult]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[mode,setMode]=useState('skip');
  async function choose(event) {
    const selected=event.target.files?.[0];setFile(null);setPreview(null);setResult(null);setError('');
    if(!selected)return;
    if(selected.size>2*1024*1024||! /\.(xlsx|csv)$/i.test(selected.name)){setError('Chọn .xlsx/.csv không quá 2 MB.');return;}
    setBusy(true);
    try {
      const content=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);reader.onerror=()=>reject(new Error('Không đọc được file.'));reader.readAsDataURL(selected);});
      setFile({filename:selected.name,content});
    }catch(e){setError(e.message);}finally{setBusy(false);}
  }
  async function inspect() {setBusy(true);setError('');setResult(null);try{setPreview(await customerApi('/import/preview',{method:'POST',body:JSON.stringify(file)}));}catch(e){setError(e.message);setPreview(null);}finally{setBusy(false);}}
  async function commit() {
    if(!window.confirm(`Xác nhận nhập các dòng hợp lệ từ ${file.filename}? Khách hàng cũ sẽ không bị ghi đè.`))return;
    setBusy(true);setError('');
    try{const data=await customerApi('/import/commit',{method:'POST',body:JSON.stringify({...file,ticket:preview.ticket,mode})});setResult(data);setPreview(null);onImported(data.summary);}
    catch(e){setError(e.message);}finally{setBusy(false);}
  }
  const report=result?.rows??preview?.rows;
  return <section className="customer-import">
    <h3>Nhập khách hàng từ Excel/CSV</h3>
    <p>Tối đa 500 dòng, 2 MB. Mã và số điện thoại cần định dạng văn bản để giữ số 0 đầu.</p>
    <a href="/api/customers/template" download>Tải Excel mẫu</a>
    <label>Chọn file<input type="file" accept=".xlsx,.csv" onChange={choose} disabled={busy}/></label>
    <button type="button" disabled={!file||busy} onClick={inspect}>{busy?'Đang xử lý...':'Xem trước và kiểm tra'}</button>
    {error&&<p className="auth-error" role="alert">{error}</p>}
    {preview&&<>
      <p role="status">{preview.summary.valid} dòng hợp lệ · {preview.summary.duplicates} dòng trùng · {preview.summary.invalid} dòng sai. Chưa ghi vào database.</p>
      <label>Cách nhập<select value={mode} disabled={busy} onChange={e=>setMode(e.target.value)}><option value="skip">Nhập dòng hợp lệ, bỏ qua dòng trùng/sai</option><option value="strict">Chỉ nhập nếu tất cả dòng hợp lệ</option></select></label>
      <button type="button" onClick={commit} disabled={busy||!preview.summary.valid||(mode==='strict'&&(preview.summary.duplicates+preview.summary.invalid>0))}>Xác nhận nhập</button>
    </>}
    {result&&<p className="auth-success" role="status">Thành công: {result.summary.success} · Bỏ qua: {result.summary.skipped} · Thất bại: {result.summary.failed}.</p>}
    {report&&<>
      {report.some(r=>r.errors.length>0)&&<><button type="button" onClick={()=>downloadErrors(report)}>Tải danh sách dòng lỗi/trùng</button><p className="muted">Báo cáo lỗi có thêm cột dòng nguồn và lý do. Khi nhập lại, chuyển dữ liệu đã sửa vào đúng 5 cột của mẫu.</p></>}
      <div className="account-table customer-preview"><table><thead><tr><th>Dòng</th><th>Mã</th><th>Họ tên</th><th>Điện thoại</th><th>Trạng thái / lỗi</th></tr></thead><tbody>{report.map(r=><tr key={r.row}><td>{r.row}</td><td>{r.value.code}</td><td>{r.value.name}</td><td>{r.value.phone}</td><td>{({valid:'Hợp lệ',duplicate:'Trùng',invalid:'Sai dữ liệu',success:'Đã nhập',skipped:'Bỏ qua',failed:'Thất bại'})[r.status]}{r.errors.length>0&&<p>{r.errors.join(' ')}</p>}</td></tr>)}</tbody></table></div>
    </>}
  </section>;
}
const statuses={Draft:'Nháp',Processing:'Đang xử lý',Completed:'Hoàn thành',Cancelled:'Đã hủy'};
function CustomerDetail({ id, onClose }) {
  const [customer,setCustomer]=useState(null),[orders,setOrders]=useState(null),[page,setPage]=useState(1),[error,setError]=useState(''),[loading,setLoading]=useState(true);
  useEffect(()=>{
    const controller=new AbortController();setLoading(true);setError('');
    Promise.all([customerApi(`/${id}`,{signal:controller.signal}),customerApi(`/${id}/orders?page=${page}`,{signal:controller.signal})])
      .then(([c,o])=>{if(!controller.signal.aborted){setCustomer(c.data);setOrders(o);}}).catch(e=>{if(!controller.signal.aborted)setError(e.message);}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return()=>controller.abort();
  },[id,page]);
  return <section className="customer-detail"><div className="panel-title-row"><h3>Chi tiết khách hàng</h3><button onClick={onClose}>Đóng</button></div>
    {error?<p className="auth-error" role="alert">{error}</p>:loading?<p role="status">Đang tải...</p>:customer&&<>
      <dl><dt>Mã / tên</dt><dd>{customer.code} · {customer.name}</dd><dt>Điện thoại / email</dt><dd>{customer.phone||'Chưa có'} · {customer.email||'Chưa có'}</dd><dt>Địa chỉ</dt><dd>{customer.address||'Chưa có'}</dd><dt>Ngày tạo</dt><dd>{new Date(customer.createdAt).toLocaleString('vi-VN')}</dd></dl>
      <h3>Lịch sử đơn hàng trong phạm vi được phép</h3>
      <div className="account-table"><table><thead><tr><th>Mã đơn</th><th>Ngày</th><th>Chi nhánh</th><th>Nhân viên</th><th>Tổng tiền</th><th>Trạng thái</th></tr></thead><tbody>{orders.data.map(o=><tr key={o.id}><td><a href={'#/sales?orderId='+o.id}>{o.code}</a></td><td>{new Date(o.createdAt).toLocaleString('vi-VN')}</td><td>{o.storeName}</td><td>{o.employeeName}</td><td>{Number(o.total).toLocaleString('vi-VN')} đ</td><td>{statuses[o.status]??o.status}</td></tr>)}</tbody></table>{!orders.data.length&&<p>Chưa có đơn hàng trong phạm vi được phép.</p>}</div>
      <div className="panel-title-row"><button disabled={page===1} onClick={()=>setPage(p=>p-1)}>Trước</button><span>Trang {page}</span><button disabled={page*20>=orders.pagination.total} onClick={()=>setPage(p=>p+1)}>Sau</button></div>
    </>}
  </section>;
}
export default function Customers({ user }) {
  const [rows,setRows]=useState([]),[search,setSearch]=useState(''),[page,setPage]=useState(1),[total,setTotal]=useState(0),[loading,setLoading]=useState(true),[error,setError]=useState('');
  const [editing,setEditing]=useState(null),[detail,setDetail]=useState(null),[showImport,setShowImport]=useState(false),[refresh,setRefresh]=useState(0),[message,setMessage]=useState('');
  useEffect(()=>{
    const controller=new AbortController();setLoading(true);setError('');
    const timer=setTimeout(()=>customerApi(`?${new URLSearchParams({search,page:String(page)})}`,{signal:controller.signal})
      .then(data=>{if(!controller.signal.aborted){setRows(data.data);setTotal(data.pagination.total);}}).catch(e=>{if(!controller.signal.aborted)setError(e.message);}).finally(()=>{if(!controller.signal.aborted)setLoading(false);}),200);
    return()=>{clearTimeout(timer);controller.abort();};
  },[search,page,refresh]);
  function saved(c){setEditing(null);setMessage(`Đã lưu khách hàng ${c.code}.`);setPage(1);setRefresh(v=>v+1);}
  return <section className="accounts-panel">
    <div className="panel-title-row"><button onClick={()=>{setEditing({});setDetail(null);}}>Thêm khách hàng</button>{user.role==='Admin'&&<button onClick={()=>setShowImport(v=>!v)}>{showImport?'Đóng nhập Excel':'Nhập từ Excel'}</button>}<button disabled={loading} onClick={()=>setRefresh(v=>v+1)}>Tải lại</button></div>
    {message&&<p className="auth-success" role="status">{message}</p>}
    {editing&&<><h3>{editing.id?'Chỉnh sửa khách hàng':'Khách hàng mới'}</h3><CustomerForm key={editing.id??'new'} customer={editing} onSaved={saved} onCancel={()=>setEditing(null)}/></>}
    {showImport&&<CustomerImport onImported={()=>{setPage(1);setRefresh(v=>v+1);}}/>}
    {detail&&<CustomerDetail key={detail} id={detail} onClose={()=>setDetail(null)}/>}
    <label>Tìm tên, mã hoặc điện thoại<input value={search} maxLength={200} onChange={e=>{setSearch(e.target.value);setPage(1);}}/></label>
    {error?<p className="auth-error" role="alert">{error}</p>:loading?<p role="status">Đang tải khách hàng...</p>:<>
      <p>{total} khách hàng</p><div className="account-table"><table><thead><tr><th>Mã khách hàng</th><th>Họ tên</th><th>Điện thoại</th><th>Email</th><th>Thao tác</th></tr></thead><tbody>{rows.map(c=><tr key={c.id}><td>{c.code}</td><td>{c.name}</td><td>{c.phone||'Chưa có'}</td><td>{c.email||'Chưa có'}</td><td><button onClick={()=>{setDetail(c.id);setEditing(null);}}>Chi tiết / lịch sử</button>{user.role==='Admin'&&<button onClick={()=>{setEditing(c);setDetail(null);}}>Sửa</button>}</td></tr>)}</tbody></table>{!rows.length&&<p>{search?'Không có khách hàng khớp tìm kiếm.':'Chưa có khách hàng. Bạn có thể thêm mới hoặc nhập từ Excel.'}</p>}</div>
      <div className="panel-title-row"><button disabled={page===1} onClick={()=>setPage(p=>p-1)}>Trang trước</button><span>Trang {page} / {Math.max(1,Math.ceil(total/20))}</span><button disabled={page*20>=total} onClick={()=>setPage(p=>p+1)}>Trang sau</button></div>
    </>}
  </section>;
}
