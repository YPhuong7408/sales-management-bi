import React,{useEffect,useState} from 'react';
import {formatMoney} from './money.js';
import {analyticsView} from './AnalyticsView.jsx';
import SmartAlerts from './SmartAlerts.jsx';
import './stock-history.css';

const names={intake:'Nhập kho tổng',transfer:'Cấp chi nhánh',low:'Cần bổ sung',near:'Gần ngưỡng',ok:'Đủ hàng',unset:'Chưa đặt ngưỡng',
  PURCHASE_IN:'Nhập kho',TRANSFER_OUT:'Xuất cấp',TRANSFER_IN:'Nhận cấp',SALE_OUT:'Bán hàng'};
const when=t=>new Date(t).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'});
const count=n=>Number(n).toLocaleString('vi-VN');
const read=async(path,signal)=>{
  const response=await fetch('/api/inventory/history/view/'+analyticsView+'/'+path,{signal});
  if(!response.ok)throw new Error('Không tải được dữ liệu kho. Hãy kiểm tra kết nối và quyền xem.');
  return response.json();
};
function Grid({headers,children}){
  return <div className="account-table"><table><thead><tr>{headers.map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{children}</tbody></table></div>;
}
function Detail({row,close}){
  const [data,setData]=useState(null),[error,setError]=useState('');
  useEffect(()=>{
    const c=new AbortController();
    read(row.kind?row.kind+'/'+row.id:'stock/'+row.warehouseId+'?product='+row.productId,c.signal)
      .then(d=>{if(!c.signal.aborted)setData(d);}).catch(e=>{if(!c.signal.aborted)setError(e.message);});
    return ()=>c.abort();
  },[row]);
  return <section className="customer-detail">
    <div className="panel-title-row"><h3>{row.code||row.sku} · {row.warehouse}</h3><button onClick={close}>Đóng</button></div>
    {error?<p role="alert">{error}</p>:!data?<p role="status">Đang tải chi tiết…</p>:<>
      {data.lots.length?<Grid headers={['Mã lô','Sản phẩm','Hạn dùng','Số lượng','Đơn vị','Giá nhập']}>
        {data.lots.map(l=><tr key={l.lot}><td>{l.lot}</td><td>{l.sku} · {l.name}</td><td>{l.expiry?.split('-').reverse().join('/')||'—'}</td><td>{count(l.quantity)}</td><td>{l.unit}</td><td>{l.cost?formatMoney(l.cost):'—'}</td></tr>)}
      </Grid>:<p>Không có lô còn hàng.</p>}
      {!!data.moves.length&&<><h4>Lịch sử biến động · {row.unit}</h4><Grid headers={['Thời điểm','Chứng từ','Nghiệp vụ','Thay đổi','Tồn sau']}>
        {data.moves.map((m,i)=><tr key={i}><td>{when(m.at)}</td><td>{m.code}</td><td>{names[m.kind]||m.kind}</td><td>{m.quantity>0?'+':''}{count(m.quantity)}</td><td>{count(m.balance)}</td></tr>)}
      </Grid></>}
    </>}
  </section>;
}

export default function StockHistory({user,inventory=false,children}){
  const [hash,setHash]=useState(location.hash);
  const [live,setLive]=useState(false);
  useEffect(()=>{
    const update=()=>{setHash(location.hash);setLive(false);};
    window.addEventListener('hashchange',update);
    return ()=>window.removeEventListener('hashchange',update);
  },[]);
  if(!['sales25','history24'].includes(analyticsView))return children;
  return <section className="accounts-panel stock-history">
    <div className="segmented-tabs" role="group" aria-label="Nguồn kho">
      <button aria-pressed={!live} onClick={()=>setLive(false)}>Lịch sử · {analyticsView==='sales25'?25:24} tháng</button>
      <button aria-pressed={live} onClick={()=>setLive(true)}>Vận hành hiện tại</button>
    </div>
    {live?children:<HistoryTable key={hash} user={user} inventory={inventory} hash={hash}/>}
  </section>;
}

function HistoryTable({user,inventory,hash}){
  const [loading,setLoading]=useState(true),[error,setError]=useState(''),[rows,setRows]=useState([]);
  const [query,setQuery]=useState(''),[warehouse,setWarehouse]=useState(''),[page,setPage]=useState(1);
  const [selected,select]=useState(null),[revision,reload]=useState(0);
  const params=new URLSearchParams(hash.split('?')[1]);
  const [category,setCategory]=useState(inventory?(params.get('smart')?'smart':params.get('alert')==='low'?'low':''):
    params.get('view')==='central'?'intake':params.get('view')==='receipts'?'transfer':'');
  useEffect(()=>{
    const c=new AbortController();
    setLoading(true);setError('');
    read(inventory?'stock':'documents',c.signal).then(d=>{
        if(c.signal.aborted)return;
        setRows(d.data);
        const store=params.get('store');
        if(inventory&&store)setWarehouse(d.data.find(r=>String(r.storeId)===store)?.warehouse??'');
        if(inventory&&params.get('alert')==='low'&&d.data.every(r=>r.level==='unset'))setCategory('unset');
      })
      .catch(e=>{if(!c.signal.aborted)setError(e.message);})
      .finally(()=>{if(!c.signal.aborted)setLoading(false);});
    return ()=>c.abort();
  },[inventory,revision]);
  const change=(setter,v)=>{setter(v);setPage(1);select(null);};
  const groups=inventory?['low','near','ok','unset']:['intake','transfer'];
  const visible=rows.filter(r=>!warehouse||r.warehouse===warehouse);
  const filtered=visible.filter(r=>
    (!category||(r.kind||r.level)===category)&&[r.name,r.sku,r.warehouse,r.code].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  const pages=Math.max(1,Math.ceil(filtered.length/20));
  return <>
    <p className="dash-context">Đến {analyticsView==='sales25'?'21/12/2026':'30/11/2026'} · Chỉ tra cứu. Chọn Vận hành hiện tại để lập hoặc duyệt phiếu.</p>
    <div className="segmented-tabs">
      <button aria-pressed={!category} onClick={()=>change(setCategory,'')}>Tất cả ({count(visible.length)})</button>
      {groups.map(k=>{
        const n=visible.filter(r=>(r.kind||r.level)===k).length;
        return (n>0||category===k)?<button key={k} aria-pressed={category===k} onClick={()=>change(setCategory,k)}>{names[k]} ({count(n)})</button>:null;
      })}
      {inventory&&<button aria-pressed={category==='smart'} onClick={()=>change(setCategory,'smart')}>Cảnh báo thông minh</button>}
    </div>
    {category==='smart'?<SmartAlerts historical user={user} onClose={()=>change(setCategory,'')}/>:<>
      <div className="filter-bar">
        <label>{inventory?'Tìm mã hoặc tên sản phẩm':'Tìm mã phiếu'}<input type="search" value={query} onChange={e=>change(setQuery,e.target.value)}/></label>
        <label>Kho nhận / lưu trữ<select value={warehouse} onChange={e=>change(setWarehouse,e.target.value)}>
          <option value="">Tất cả kho được phép</option>{[...new Set(rows.map(r=>r.warehouse))].sort().map(w=><option key={w}>{w}</option>)}
        </select></label>
        <button onClick={()=>change(reload,revision+1)}>Tải lại</button>
      </div>
      {loading?<p role="status">Đang tải lịch sử kho…</p>:error?<p role="alert">{error}</p>:selected?<Detail row={selected} close={()=>select(null)}/>:!filtered.length?<p>Không có dữ liệu phù hợp bộ lọc.</p>:<>
        <Grid headers={inventory?['Sản phẩm','Kho','Đơn vị','Ghi sổ','Đang giữ','Khả dụng','Ngưỡng','Trạng thái','Chi tiết']:['Mã phiếu','Loại phiếu','Kho nhận','Thời điểm','Giá trị','Trạng thái','Chi tiết']}>
          {filtered.slice((page-1)*20,page*20).map(r=>inventory?
            <tr key={r.warehouseId+'-'+r.productId}><td><strong>{r.sku}</strong><br/>{r.name}</td><td>{r.warehouse}</td><td>{r.unit}</td><td>{count(r.onHand)}</td><td>{count(r.reserved)}</td><td><strong>{count(r.available)}</strong></td><td>{r.minimum??'—'}</td><td><span className={'dash-level '+(r.level==='low'?'red':r.level==='near'?'yellow':r.level==='ok'?'green':'unconfigured')}>{names[r.level]}</span></td><td><button onClick={()=>select(r)}>Lô và biến động</button></td></tr>:
            <tr key={r.kind+r.id}><td><strong>{r.code}</strong></td><td>{names[r.kind]}</td><td>{r.warehouse}</td><td>{when(r.at)}</td><td>{r.amount?formatMoney(r.amount):'—'}</td><td>{r.kind==='transfer'?'Đã nhận':'Đã xác nhận'}</td><td><button onClick={()=>select(r)}>Chi tiết</button></td></tr>)}
        </Grid>
        <div className="warehouse-actions"><button disabled={page===1} onClick={()=>setPage(page-1)}>Trang trước</button>
          <span>{count(filtered.length)} kết quả · Trang {page}/{pages}</span>
          <button disabled={page>=pages} onClick={()=>setPage(page+1)}>Trang sau</button></div>
      </>}
    </>}
  </>;
}
