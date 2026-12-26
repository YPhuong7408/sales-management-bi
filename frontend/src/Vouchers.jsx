import React,{useState,useEffect} from 'react';
import {formatMoney as cash} from './money.js';
import { IconPlus, IconRefresh } from './components/Icons.jsx';
import { SkeletonTable, StatusBadge } from './components/UiPrimitives.jsx';
import './vouchers.css';

const statuses={pending:'Chưa bắt đầu',active:'Đang hoạt động',expired:'Hết hạn',exhausted:'Hết lượt sử dụng',disabled:'Ngừng hoạt động'};
const statusTones={pending:'info',active:'success',expired:'danger',exhausted:'warning',disabled:'neutral'};
const types={percent:'Phần trăm',fixed:'Số tiền cố định'};
const local=s=>s?new Date(Date.parse(s)+7*3600000).toISOString().slice(0,19):'';
const time=s=>new Date(s).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'});
const options=obj=>Object.entries(obj).map(([key,label])=><option key={key} value={key}>{label}</option>);
async function api(path,method='GET',data,signal){
  const response=await fetch('/api/vouchers'+path,{method,signal,headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
  const result=await response.json();
  if(!response.ok) throw new Error(result.message||'Không thể xử lý mã.');
  return result;
}

function totals(rows,key){
  const amount=rows.reduce((n,r)=>n+BigInt(r[key].replace('.','')),0n);
  return cash(String(amount/100n)+'.'+String(amount%100n).padStart(2,'0'));
}

function Editor({row,busy,onSave,onClose}){
  const [type,setType]=useState(row.type||'percent');
  function submit(event){
    event.preventDefault();
    const data=Object.fromEntries(new FormData(event.currentTarget));
    onSave({...data,id:row.id,version:row.version,active:!!data.active,
      start:new Date(data.start+'+07:00').toISOString(),end:new Date(data.end+'+07:00').toISOString(),
      limit:Number(data.limit),perCustomer:data.perCustomer?Number(data.perCustomer):null,cap:data.cap||null});
  }
  return <form className="account-form voucher-editor" onSubmit={submit}>
    <label>Mã giảm giá<input name="code" required maxLength={32} defaultValue={row.code} readOnly={!!row.id}/></label>
    <label>Tên chương trình<input name="name" required maxLength={150} defaultValue={row.name}/></label>
    <label>Mô tả<input name="description" maxLength={500} defaultValue={row.description}/></label>
    <label>Loại giảm<select name="type" value={type} onChange={e=>setType(e.target.value)}>{options(types)}</select></label>
    <label>Giá trị ({type==='percent'?'%':'đ'})<input name="value" required inputMode="decimal" defaultValue={row.value}/></label>
    <label>Giảm tối đa (đ, tùy chọn)<input name="cap" inputMode="decimal" defaultValue={row.cap}/></label>
    <label>Đơn tối thiểu (đ)<input name="minimum" required inputMode="decimal" defaultValue={row.minimum??'0'}/></label>
    {['start','end'].map(k=><label key={k}>{k==='start'?'Bắt đầu':'Kết thúc'} (giờ VN)
      <input type="datetime-local" step="1" required name={k} defaultValue={local(row[k])}/></label>)}
    <label>Tổng lượt tối đa<input type="number" name="limit" required min="1" defaultValue={row.limit}/></label>
    <label>Lượt mỗi khách (tùy chọn)<input type="number" name="perCustomer" min="1" defaultValue={row.perCustomer}/></label>
    <label>Kích hoạt<input type="checkbox" name="active" defaultChecked={row.active??true}/></label>
    <button disabled={busy}>Lưu chương trình</button><button type="button" disabled={busy} onClick={onClose}>Hủy</button>
  </form>;
}

function History({row,onClose}){
  return <section className="customer-detail">
    <div className="panel-title-row"><h3>{row.code} · {row.name}</h3><button onClick={onClose}>Đóng</button></div>
    <p>{row.description}</p>
    <p>{time(row.start)} – {time(row.end)} · Đơn từ {cash(row.minimum)} · Trần {row.cap?cash(row.cap):'không giới hạn'} · Lượt mỗi khách {row.perCustomer??'không giới hạn'}</p>
    <p>Tạo lúc {time(row.createdAt)} · Cập nhật {time(row.updatedAt)}</p>
    <p>{row.used} đơn hoàn tất · Trước mã {cash(row.beforeAmount)} · Đã giảm {cash(row.saved)} · Sau mã {cash(row.afterAmount)}</p>
    {row.history.length?<div className="account-table"><table><thead><tr><th>Đơn</th><th>Hoàn tất</th><th>ID cửa hàng</th><th>ID khách</th><th>Trước mã</th><th>Giảm</th><th>Sau mã</th></tr></thead>
      <tbody>{row.history.map(h=><tr key={h.code}><td>{h.code}</td><td>{time(h.completedAt)}</td><td>{h.storeId}</td><td>{h.customerId??'Khách lẻ'}</td><td>{cash(h.beforeAmount)}</td><td>{cash(h.saved)}</td><td>{cash(h.afterAmount)}</td></tr>)}</tbody></table></div>:<p>Chưa có lượt sử dụng.</p>}
  </section>;
}

export default function Vouchers(){
  const [filters,setFilters]=useState({search:'',type:'',status:''});
  const [result,setResult]=useState(null),[editing,edit]=useState(null),[detail,show]=useState(null);
  const [error,setError]=useState(''),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true);
  useEffect(()=>{
    const c=new AbortController();
    setLoading(true);
    const timer=setTimeout(()=>api('?'+new URLSearchParams(filters),'GET',undefined,c.signal)
      .then(r=>{if(!c.signal.aborted){setResult(r);setError('');}})
      .catch(e=>{if(!c.signal.aborted){setError(e.message);setResult(null);}})
      .finally(()=>{if(!c.signal.aborted)setLoading(false);}),200);
    return ()=>{clearTimeout(timer);c.abort();};
  },[filters]);
  async function run(row,read=false){
    setBusy(true);setError('');
    try{
      const r=await api(row.id?'/'+row.id:'',read?'GET':row.id?'PUT':'POST',read?undefined:row);
      edit(null);show(read?r.data:null);
      if(!read)setFilters(f=>({...f}));
    }catch(e){setError(e.message);}finally{setBusy(false);}
  }
  const filter=k=>({value:filters[k],onChange:e=>setFilters({...filters,[k]:e.target.value})});
  return <section className="accounts-panel vouchers">
    {result&&<div className="voucher-summary">{Object.entries({count:'Tổng số mã',active:'Đang hoạt động',expired:'Hết hạn',used:'Lượt sử dụng'}).map(([k,label])=><div key={k}>{label}<strong>{result.summary[k].toLocaleString('vi-VN')}</strong></div>)}</div>}
    {error&&<p className="auth-error" role="alert">{error}</p>}
    {busy&&<p role="status">Đang xử lý…</p>}
    {editing?<Editor row={editing} busy={busy} onSave={run} onClose={()=>{edit(null);setError('');}}/>:<>
      {detail&&<History row={detail} onClose={()=>show(null)}/>}
      <div className="filter-bar" style={{ margin: '14px 0' }}>
        <label>Tìm chương trình<input type="search" placeholder="Mã hoặc tên..." {...filter('search')}/></label>
        <label>Loại giảm<select {...filter('type')}><option value="">Tất cả loại</option>{options(types)}</select></label>
        <label>Trạng thái<select {...filter('status')}><option value="">Tất cả trạng thái</option>{options(statuses)}</select></label>
        <div className="filter-bar-actions">
          <button disabled={busy} onClick={()=>{show(null);edit({});setError('');}}><IconPlus size={15}/> Tạo mã giảm giá</button>
          <button type="button" className="btn-secondary" disabled={busy} onClick={()=>{show(null);setFilters({...filters});}}><IconRefresh size={14}/> Tải lại</button>
        </div>
      </div>
      {!loading&&result?.data.length>0&&<p className="dash-context" style={{ marginBottom: 8 }} aria-live="polite">
        Theo bộ lọc · <strong>{result.data.reduce((n,r)=>n+r.used,0)}</strong> đơn dùng mã · Trước mã {totals(result.data,'beforeAmount')} · Giảm {totals(result.data,'saved')} · Sau mã {totals(result.data,'afterAmount')}
      </p>}
      {loading?<SkeletonTable rows={5} cols={6}/>:result&&(result.data.length?<div className="account-table"><table>
        <caption>Xếp theo số đơn hoàn tất sử dụng mã, từ cao xuống thấp</caption>
        <thead><tr><th>Chương trình</th><th className="num">Mức giảm</th><th>Hết hạn</th><th>Trạng thái</th><th className="num">Đã dùng / Còn lại</th><th className="num">Tiền giảm</th><th>Thao tác</th></tr></thead>
        <tbody>{result.data.map(r=><tr key={r.id}>
          <td><strong>{r.code}</strong><div className="muted" style={{ fontSize: 12 }}>{r.name}</div></td><td className="num"><strong>{r.type==='fixed'?cash(r.value):r.value+'%'}</strong></td>
          <td>{time(r.end)}</td><td><StatusBadge tone={statusTones[r.status]||'neutral'}>{statuses[r.status]}</StatusBadge></td><td className="num">{r.used} / {r.remaining}</td><td className="num">{cash(r.saved)}</td>
          <td><button disabled={busy} onClick={()=>run(r,true)}>Lịch sử</button>
            <button disabled={busy} onClick={()=>{show(null);edit(r);setError('');}}>Sửa</button>
            <button className={r.active?'btn-danger':''} disabled={busy} onClick={()=>run({...r,active:!r.active})}>{r.active?'Ngừng':'Kích hoạt'}</button></td>
        </tr>)}</tbody></table></div>:<p className="dash-empty" style={{ padding: 16 }}>Không có mã giảm giá phù hợp.</p>)}
    </>}
  </section>;
}
