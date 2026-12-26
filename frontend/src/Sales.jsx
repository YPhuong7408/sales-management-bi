import SaleReceipt, {downloadReceipt, SaleLotTrace} from './SaleReceipt.jsx';
import React, { useEffect, useState } from 'react';
import { CustomerForm, customerApi } from './Customers.jsx';
import {formatMoney} from './money.js';
import { IconPlus, IconRefresh } from './components/Icons.jsx';
import { SkeletonTable, StatusBadge } from './components/UiPrimitives.jsx';
export const saleStatuses={Draft:'Nháp',Processing:'Đang xử lý',Completed:'Hoàn thành',Cancelled:'Đã hủy',Returned:'Đã trả hàng'};
const saleStatusTones={Draft:'neutral',Processing:'info',Completed:'success',Cancelled:'danger'};
const cash=formatMoney;
async function api(path='',options={}){
  const response=await fetch('/api/sales'+path,{...options,headers:{'Content-Type':'application/json'}});const data=await response.json();if(!response.ok)throw new Error(data.message||'Không xử lý được đơn bán.');return data;
}
function token(){return Array.from(crypto.getRandomValues(new Uint8Array(12)),v=>v.toString(16).padStart(2,'0')).join('');}
function SaleEditor({user,stores,order,onClose,onSaved}){
  const [storeId,setStoreId]=useState(order?.storeId??user.storeId??stores[0]?.id??''),[employeeId,setEmployeeId]=useState(order?.employeeId??user.employeeId??''),[employees,setEmployees]=useState([]);
  const [customer,setCustomer]=useState(order?.customerId?{id:order.customerId,name:order.customerName}:null),[customerSearch,setCustomerSearch]=useState(''),[customers,setCustomers]=useState([]),[showCustomer,setShowCustomer]=useState(false);
  const [customerLoading,setCustomerLoading]=useState(false),[customerError,setCustomerError]=useState(''),[customerNotice,setCustomerNotice]=useState('');
  const [productSearch,setProductSearch]=useState(''),[products,setProducts]=useState([]),[items,setItems]=useState(order?.items.map(i=>({productId:i.productId,quantity:i.quantity,name:i.name,unit:i.unit,discount:i.discount}))??[]);
  const [offers,setOffers]=useState([]);
  const [voucherCode,setVoucher]=useState(order?.voucherCode??''),[inputCode,setInputCode]=useState(order?.voucherCode??'');
  const [retry,recheck]=useState(0);
  const [quote,setQuote]=useState(null),[error,setError]=useState(''),[lookupError,setLookupError]=useState(''),[busy,setBusy]=useState(false),[quoting,setQuoting]=useState(false),[optionsLoading,setOptionsLoading]=useState(true);
  const [clientToken]=useState(token);
  const body=()=>({voucherCode:voucherCode||null,storeId:Number(storeId),...(employeeId?{employeeId:Number(employeeId)}:{}),customerId:customer?.id??null,items:items.map(i=>({productId:i.productId,quantity:i.quantity,discount:/^\d+(\.\d{1,2})?$/.test(i.discount??'0.00')?(i.discount??'0.00').split('.')[0]+'.'+((i.discount??'0.00').split('.')[1]??'').padEnd(2,'0'):i.discount})),...(order?{version:order.version}:{clientToken})});
  useEffect(()=>{
    const controller=new AbortController();setOptionsLoading(true);setLookupError('');
    if(!storeId){setOffers([]);setEmployees([]);setOptionsLoading(false);return;}
    api(`/options?storeId=${storeId}`,{signal:controller.signal}).then(data=>{if(!controller.signal.aborted){setEmployees(data.employees);setOffers(data.offers??[]);}}).catch(e=>{if(!controller.signal.aborted)setLookupError(e.message);}).finally(()=>{if(!controller.signal.aborted)setOptionsLoading(false);});
    return()=>controller.abort();
  },[storeId]);
  useEffect(()=>{
    const controller=new AbortController();setCustomerLoading(true);setCustomerError('');
    const timer=setTimeout(()=>customerApi('?'+new URLSearchParams({search:customerSearch,pageSize:'20'}),{signal:controller.signal})
      .then(data=>{if(!controller.signal.aborted)setCustomers(data.data);}).catch(e=>{if(!controller.signal.aborted){setCustomers([]);setCustomerError(e.message);}}).finally(()=>{if(!controller.signal.aborted)setCustomerLoading(false);}),200);
    return()=>{clearTimeout(timer);controller.abort();};
  },[customerSearch]);
  useEffect(()=>{
    const controller=new AbortController();const timer=setTimeout(async()=>{
      try{const response=await fetch('/api/products?'+new URLSearchParams({search:productSearch,active:'1',priceStatus:'priced',pageSize:'20'}),{signal:controller.signal});const data=await response.json();if(!response.ok)throw new Error(data.message||'Không tải được sản phẩm.');if(!controller.signal.aborted)setProducts(data.data.filter(p=>p.sellable));}
      catch(e){if(!controller.signal.aborted)setLookupError(e.message);}
    },200);return()=>{clearTimeout(timer);controller.abort();};
  },[productSearch]);
  const signature=JSON.stringify({storeId,voucherCode,retry,customerId:customer?.id,items:items.map(i=>[i.productId,i.quantity,i.discount])});
  useEffect(()=>{
    const controller=new AbortController();setQuote(null);setError('');
    if(!items.length||!storeId||items.some(i=>!Number.isInteger(i.quantity)||i.quantity<1||i.quantity>1000000)){setQuoting(false);return;}
    setQuoting(true);const timer=setTimeout(()=>api('/quote',{method:'POST',signal:controller.signal,body:JSON.stringify(body())})
      .then(data=>{if(!controller.signal.aborted)setQuote(data);}).catch(e=>{if(!controller.signal.aborted)setError(e.message);}).finally(()=>{if(!controller.signal.aborted)setQuoting(false);}),250);
    return()=>{clearTimeout(timer);controller.abort();};
  },[signature]);
  async function save(event){event.preventDefault();if(!quote)return;setBusy(true);setError('');try{const result=await api(order?`/${order.id}`:'',{method:order?'PATCH':'POST',body:JSON.stringify(body())});onSaved(result.data);}catch(e){setError(e.message);}finally{setBusy(false);}}
  function add(product){setItems(current=>current.some(i=>i.productId===product.id)?current.map(i=>i.productId===product.id?{...i,quantity:i.quantity+1}:i):[...current,{productId:product.id,quantity:1,name:product.name,unit:product.unit,discount:'0.00'}]);}
  return <section className="customer-detail"><div className="panel-title-row"><h3>{order?`Sửa đơn ${order.code}`:'Tạo đơn nháp'}</h3><button disabled={busy} onClick={onClose}>Đóng</button></div>
    <p>Đơn nháp chưa giữ hàng hoặc trừ kho. Bán theo đúng đơn vị hiện có; chưa hỗ trợ tự tách thùng/lốc, giá sỉ hoặc khuyến mãi.</p>
    {lookupError&&<p className="auth-error" role="alert">{lookupError}</p>}
    <div className="account-form">
      {user.role==='Admin'?<label>Chi nhánh<select value={storeId} disabled={busy||Boolean(order)} onChange={e=>{setStoreId(Number(e.target.value));setEmployeeId(user.role==='Admin'?'':user.employeeId);}}><option value="">Chọn chi nhánh</option>{stores.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>:<p>Chi nhánh: {stores.find(s=>s.id===user.storeId)?.name??'Chưa được phân công'}</p>}
      {user.role==='Admin'?<label>Người bán ghi trên đơn<select value={employeeId} disabled={busy||optionsLoading||Boolean(order)} onChange={e=>setEmployeeId(Number(e.target.value))}><option value="">Chọn nhân viên thực tế</option>{employees.map(e=><option key={e.id} value={e.id}>{e.name}</option>)}</select></label>:<p>Người thực hiện: {user.name}</p>}
    </div>
    {!optionsLoading&&!employees.length&&<p className="auth-error">Chưa có nhân viên đang hoạt động tại chi nhánh. Admin cần cấp tài khoản tại Phân quyền trước khi lập đơn.</p>}
    <div className="account-form"><label>Tìm khách hàng theo tên/điện thoại<input value={customerSearch} disabled={busy} onChange={e=>setCustomerSearch(e.target.value)} maxLength={200}/></label>
      <label>Khách hàng<select value={customer?.id??''} disabled={busy} onChange={e=>setCustomer(customers.find(c=>c.id===Number(e.target.value))??null)}><option value="">Khách lẻ không cung cấp thông tin</option>{customer&&!customers.some(c=>c.id===customer.id)&&<option value={customer.id}>{customer.name}</option>}{customers.map(c=><option key={c.id} value={c.id}>{c.name} · {c.phone||c.code}</option>)}</select></label><button type="button" disabled={busy} onClick={()=>setShowCustomer(v=>!v)}>Thêm khách hàng mới</button></div>
    {customerLoading&&<p role="status">Đang tìm khách hàng đã lưu...</p>}
    {customerError&&<p className="auth-error" role="alert">{customerError}</p>}
    {!customerLoading&&!customerError&&customerSearch&&!customers.length&&<p>Không có khách hàng phù hợp. Bạn có thể bấm Thêm khách hàng mới để lưu hồ sơ.</p>}
    {customer&&<p>Khách đã chọn: <strong>{customer.name}</strong>{customer.phone&&` · ${customer.phone}`} <button type="button" disabled={busy} onClick={()=>setCustomer(null)}>Chuyển sang khách lẻ</button></p>}
    {customerNotice&&<p className="auth-success" role="status">{customerNotice}</p>}
    {showCustomer&&<CustomerForm onCancel={()=>setShowCustomer(false)} onSaved={c=>{setCustomer(c);setCustomers(old=>[c,...old.filter(v=>v.id!==c.id)]);setCustomerSearch(c.phone||c.name);setCustomerNotice(`Đã lưu khách hàng ${c.name} và chọn cho đơn này. Bạn có thể tìm lại bằng tên hoặc số điện thoại ở các đơn tiếp theo.`);setShowCustomer(false);}}/>}
    <label>Tìm sản phẩm theo tên/mã<input value={productSearch} maxLength={200} disabled={busy} onChange={e=>setProductSearch(e.target.value)}/></label>
    <div className="account-table customer-preview"><table><thead><tr><th>Mã / sản phẩm</th><th>Đơn vị</th><th>Giá hiện hành</th><th>Chọn</th></tr></thead><tbody>{products.map(p=><tr key={p.id}><td>{p.sku} · {p.name}</td><td>{p.unit}</td><td>{cash(p.price)}</td><td><button disabled={busy||items.length>=50&&!items.some(i=>i.productId===p.id)} onClick={()=>add(p)}>Thêm dòng</button></td></tr>)}</tbody></table>{!products.length&&<p>Không có sản phẩm đủ giá/đơn vị phù hợp tìm kiếm.</p>}</div>
    <form onSubmit={save}>
      <div className="account-table"><table><thead><tr><th>Sản phẩm</th><th>Đơn vị</th><th>Số lượng</th><th>Tồn chi nhánh</th><th>Đơn giá</th><th>Giảm dòng (VNĐ)</th><th>Thành tiền</th><th>Thao tác</th></tr></thead><tbody>{items.map(i=>{const priced=quote?.items.find(p=>p.productId===i.productId);return <tr key={i.productId}><td>{i.name}</td><td>{i.unit}</td><td><input aria-label={`Số lượng ${i.name}`} type="number" min="1" max="1000000" step="1" value={i.quantity||''} required disabled={busy} onChange={e=>setItems(old=>old.map(p=>p.productId===i.productId?{...p,quantity:Number(e.target.value)}:p))}/></td><td>{priced?priced.stock:'—'}</td><td>{priced?cash(priced.price):'—'}</td><td>{user.role==='Staff'?cash(i.discount??'0.00'):<input aria-label={`Giảm giá ${i.name}`} inputMode="decimal" pattern="[0-9]{1,16}([.][0-9]{1,2})?" value={i.discount??'0.00'} disabled={busy} onChange={e=>setItems(old=>old.map(p=>p.productId===i.productId?{...p,discount:e.target.value}:p))}/>}</td><td>{priced?cash(priced.total):'—'}</td><td><button type="button" disabled={busy} onClick={()=>setItems(old=>old.filter(p=>p.productId!==i.productId))}>Xóa dòng</button></td></tr>;})}</tbody></table>{!items.length&&<p>Chọn ít nhất một sản phẩm.</p>}</div>
      {offers.length>0&&<div className="voucher-entry">
        <label>Chương trình đang mở
          <select disabled={busy} value={offers.some(v=>v.code===inputCode)?inputCode:''} onChange={e=>setInputCode(e.target.value)}>
            <option value="">Chọn mã rồi bấm Áp dụng</option>
            {offers.map(v=><option key={v.code} value={v.code}>{v.code} · Giảm {v.type==='percent'?parseFloat(v.value)+'%':cash(v.value)} từ {cash(v.minimum)}{v.cap?' · Tối đa '+cash(v.cap):''}{v.perCustomer?' · Cần chọn khách':''}</option>)}
          </select>
        </label>
      </div>}
      <div className="voucher-entry">
        <label>Mã giảm giá<input disabled={busy} maxLength={32} value={inputCode} onChange={e=>setInputCode(e.target.value)}
          onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();e.currentTarget.closest('.voucher-entry').querySelector('button').click();}}}/></label>
        <button type="button" disabled={busy||!items.length||!inputCode.trim()} onClick={()=>{setVoucher(inputCode.trim().toUpperCase());recheck(n=>n+1);}}>Áp dụng</button>
        {voucherCode&&<button type="button" disabled={busy} onClick={()=>{setInputCode('');setVoucher('');}}>Gỡ mã {voucherCode}</button>}
      </div>
      {quote?.voucherCode&&<p role="status">Đã áp dụng {quote.voucherCode}. Lượt dùng được kiểm tra lại khi hoàn tất.</p>}
      {quoting&&<p role="status">Đang lấy giá từ backend...</p>}{error&&<p className="auth-error" role="alert">{error}</p>}
      {quote&&<p>Tổng tiền hàng: <strong>{cash(quote.gross??quote.total)}</strong> · Giảm dòng: {cash(quote.discount)} · {quote.voucherCode&&<>Tạm tính: {cash(quote.beforeVoucher)} · Giảm theo mã: {cash(quote.voucherDiscount)} · </>}Thanh toán: <strong>{cash(quote.total)}</strong></p>}
      {quote?.items.some(i=>i.quantity>i.stock)&&<p className="muted">Có dòng vượt tồn hiện tại. Có thể lưu nháp, nhưng chưa được hoàn tất khi thiếu hàng.</p>}
      <button type="submit" disabled={busy||inputCode.trim().toUpperCase()!==voucherCode||quoting||!quote||!employeeId||optionsLoading}>{busy?'Đang lưu...':'Lưu đơn nháp'}</button>
    </form>
  </section>;
}
export default function Sales({user}){
  const local=import.meta.env.DEV&&['localhost','127.0.0.1','[::1]'].includes(location.hostname);
  const [history,setHistory]=useState(local&&!window.location.hash.includes('orderId=')&&localStorage.getItem('bi.view')!=='live');
  return <>
    {local&&<div className="segmented-tabs" role="group" aria-label="Nguồn đơn bán">
      <button aria-pressed={history} onClick={()=>setHistory(true)}>Lịch sử · 25 tháng</button>
      <button aria-pressed={!history} onClick={()=>setHistory(false)}>Đơn vận hành</button>
    </div>}
    <SalesList key={String(history)} user={user} history={history} openLive={()=>setHistory(false)}/>
  </>;
}

function SalesList({user,history,openLive}){
  const prefix=history?'/history':'';
  const [rows,setRows]=useState([]),[stores,setStores]=useState([]),[total,setTotal]=useState(0),[page,setPage]=useState(1),[filters,setFilters]=useState({search:'',status:'',storeId:'',from:'',to:''});
  const [loading,setLoading]=useState(true),[error,setError]=useState(''),[message,setMessage]=useState(''),[refresh,setRefresh]=useState(0),[detail,setDetail]=useState(null),[editing,setEditing]=useState(null),[busy,setBusy]=useState(false);
  useEffect(()=>{const controller=new AbortController();setLoading(true);setError('');const timer=setTimeout(()=>Promise.all([api('/options',{signal:controller.signal}),api(prefix+'?'+new URLSearchParams({page:String(page),...Object.fromEntries(Object.entries(filters).filter(([,v])=>v!==''))}),{signal:controller.signal})])
    .then(([options,list])=>{if(!controller.signal.aborted){setStores(options.stores);setRows(list.data);setTotal(list.pagination.total);}}).catch(e=>{if(!controller.signal.aborted)setError(e.message);}).finally(()=>{if(!controller.signal.aborted)setLoading(false);}),200);return()=>{clearTimeout(timer);controller.abort();};},[filters,page,refresh]);
  useEffect(()=>{const orderId=new URLSearchParams(window.location.hash.split('?')[1]).get('orderId');if(orderId&&/^\d+$/.test(orderId))show(Number(orderId));},[]);
  function filter(key,value){setPage(1);setFilters(old=>({...old,[key]:value}));}
  async function show(id){setBusy(true);setError('');try{const result=await api(`${prefix}/${id}`);setDetail(result.data);setEditing(null);}catch(e){setError(e.message);}finally{setBusy(false);}}
  function saved(order){setDetail(order);setEditing(null);setMessage('Đã lưu đơn nháp. Chưa trừ kho.');setRefresh(v=>v+1);}
  async function action(type){if(!window.confirm(type==='complete'?'Hoàn tất đơn và trừ tồn kho?':'Xác nhận hủy đơn?'))return;setBusy(true);setError('');try{const result=await api(`/${detail.id}/${type}`,{method:'POST',body:JSON.stringify({version:detail.version})});setDetail(result.data);setMessage(type==='complete'?'Đã hoàn tất đơn, cập nhật tồn và lịch sử kho.':'Đã hủy đơn; không trừ tồn kho.');setRefresh(v=>v+1);}catch(e){setError(e.message);}finally{setBusy(false);}}
  const canEdit=!history&&detail&&['Draft','Processing'].includes(detail.status)&&(user.role!=='Staff'||detail.employeeId===user.employeeId);
  return <section className="accounts-panel">{history&&<p className="dash-context" role="note">01/12/2024 – 21/12/2026 · Chỉ tra cứu. Chọn Đơn vận hành để bán hàng và áp dụng mã giảm giá.</p>}
    <div className="panel-title-row">{history?<button className="btn-secondary" onClick={openLive}>Chuyển sang bán hàng</button>:<button disabled={busy||!stores.length} onClick={()=>{setEditing({});setDetail(null);setError('');}}><IconPlus size={15}/> Tạo đơn hàng</button>}<button className="btn-secondary" disabled={loading||busy} onClick={()=>setRefresh(v=>v+1)}><IconRefresh size={14}/> Tải lại</button></div>
    {message&&<p className="auth-success" role="status">{message}</p>}{error&&<p className="auth-error" role="alert">{error}</p>}
    {editing&&<SaleEditor key={editing.id??'new'} user={user} stores={stores} order={editing.id?editing:null} onClose={()=>setEditing(null)} onSaved={saved}/>}
    {detail&&!history&&<SaleReceipt order={detail}/>}
    {detail&&<section className="customer-detail"><div className="panel-title-row"><h3>{detail.code} · <StatusBadge tone={saleStatusTones[detail.status]||'neutral'}>{saleStatuses[detail.status]}</StatusBadge></h3><button className="btn-secondary btn-sm" disabled={busy} onClick={()=>setDetail(null)}>Đóng chi tiết</button></div>
      <p>{detail.storeName} · Người bán: {detail.employeeName} · Khách: {detail.customerName||'Khách lẻ'}</p><p className="dash-context">Ngày tạo: {new Date(detail.createdAt).toLocaleString('vi-VN')} {detail.completedAt&&` · Hoàn tất: ${new Date(detail.completedAt).toLocaleString('vi-VN')}`}</p>
      <div className="account-table"><table><thead><tr><th>Sản phẩm</th><th>Đơn vị</th><th className="num">Số lượng</th><th className="num">Đơn giá đã lưu</th><th className="num">Giảm</th><th className="num">Thành tiền</th></tr></thead><tbody>{detail.items.map(i=><tr key={i.productId}><td><strong>{i.sku}</strong> · {i.name}</td><td>{i.unit}</td><td className="num">{i.quantity}</td><td className="num">{cash(i.price)}</td><td className="num">{cash(i.discount)}{detail.voucherCode&&<> + {cash(i.voucherDiscount)} theo mã</>}</td><td className="num"><strong>{cash(i.total)}</strong></td></tr>)}</tbody></table></div>{detail.voucherCode&&<p>Tạm tính {cash(detail.beforeVoucher)} · Mã <strong>{detail.voucherCode}</strong> giảm {cash(detail.voucherDiscount)}</p>}<p>Tổng tiền: <strong>{cash(detail.total)}</strong></p>
      {history&&<p>Kênh bán <strong>{detail.channel}</strong> · Thanh toán <strong>{detail.payment}</strong> · Giảm toàn đơn <strong>{cash(detail.orderDiscount)}</strong></p>}
      {!history&&detail.status==='Completed'&&<><SaleLotTrace id={detail.id}/><div className="warehouse-actions"><button onClick={()=>window.print()}>In phiếu / Lưu PDF</button><button className="btn-secondary" onClick={()=>downloadReceipt(detail)}>Xuất CSV</button></div></>}
      {canEdit&&user.role==='Staff'&&detail.items.some(i=>i.discount!=='0.00')&&<p className="muted">Đơn có giảm giá do Admin/Quản lý thiết lập. Cần Admin/Quản lý chỉnh sửa các dòng hàng.</p>}
      {canEdit&&<div className="warehouse-actions"><button className="btn-secondary" disabled={busy||(user.role==='Staff'&&detail.items.some(i=>i.discount!=='0.00'))} onClick={()=>{setEditing(detail);setDetail(null);}}>Sửa đơn / lấy lại giá</button><button disabled={busy} onClick={()=>action('complete')}>Hoàn tất đơn</button><button className="btn-danger" disabled={busy} onClick={()=>action('cancel')}>Hủy đơn</button></div>}
    </section>}
    <div className="filter-bar" style={{ marginBottom: 14 }}><label>Tìm mã đơn / khách hàng<input placeholder="Nhập mã đơn hoặc tên khách..." value={filters.search} maxLength={200} onChange={e=>filter('search',e.target.value)}/></label><label>Trạng thái<select value={filters.status} onChange={e=>filter('status',e.target.value)}><option value="">Tất cả</option>{Object.entries(saleStatuses).filter(([k])=>history?!['Processing','Draft'].includes(k):k!=='Returned').map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
      {user.role==='Admin'?<label>Chi nhánh<select value={filters.storeId} onChange={e=>filter('storeId',e.target.value)}><option value="">Tất cả chi nhánh</option>{stores.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>:<label>Chi nhánh<input readOnly value={stores.find(s=>s.id===user.storeId)?.name??'Chưa phân công'}/></label>}
      <label>Từ ngày<input type="date" value={filters.from} onChange={e=>filter('from',e.target.value)}/></label><label>Đến ngày<input type="date" value={filters.to} onChange={e=>filter('to',e.target.value)}/></label></div>
    {loading?<SkeletonTable rows={6} cols={6}/>:!error&&<><p className="dash-context" style={{ marginBottom: 8 }}><strong>{total.toLocaleString('vi-VN')}</strong> đơn hàng</p><div className="account-table"><table><thead><tr><th>Mã đơn</th><th>Ngày tạo</th><th>Khách hàng</th><th>Người bán</th><th>Chi nhánh</th><th className="num">Tổng tiền</th><th>Trạng thái</th><th>Thao tác</th></tr></thead><tbody>{rows.map(o=><tr key={o.id}><td><strong>{o.code}</strong></td><td>{new Date(o.createdAt).toLocaleString('vi-VN')}</td><td>{o.customerName||'Khách lẻ'}</td><td>{o.employeeName}</td><td>{o.storeName}</td><td className="num"><strong>{cash(o.total)}</strong></td><td><StatusBadge tone={saleStatusTones[o.status]||'neutral'}>{saleStatuses[o.status]}</StatusBadge></td><td><button disabled={busy} onClick={()=>show(o.id)}>Chi tiết</button></td></tr>)}</tbody></table>{!rows.length&&<p className="dash-empty" style={{ padding: 16 }}>Chưa có đơn hàng phù hợp bộ lọc.</p>}</div><div className="warehouse-actions" style={{ justifyContent: 'space-between' }}><span className="muted" style={{ fontSize: 12.5 }}>Trang {page} / {Math.max(1,Math.ceil(total/20))}</span><div style={{ display: 'flex', gap: 8 }}><button className="btn-secondary btn-sm" disabled={page===1} onClick={()=>setPage(p=>p-1)}>Trang trước</button><button className="btn-secondary btn-sm" disabled={page*20>=total} onClick={()=>setPage(p=>p+1)}>Trang sau</button></div></div></>}
  </section>;
}
