import React, { useEffect, useState } from 'react';

const roles = {Admin:'Quản trị viên',Staff:'Nhân viên cửa hàng',StoreManager:'Quản lý cửa hàng',WarehouseManager:'Quản lý kho tổng',WarehouseStaff:'Nhân viên kho tổng'};
const fold = s => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replaceAll('đ','d');
const day = s => s?.split('-').reverse().join('/') || '—';
async function request(path='',method='GET',body) {
  const res=await fetch('/api/employees'+path,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const result=await res.json();
  if(!res.ok) throw new Error(result.message||'Không xử lý được hồ sơ.');
  return result;
}

export default function Employees({user}) {
  const admin=user.role==='Admin';
  const [rows,setRows]=useState([]), [search,setSearch]=useState(''), [status,setStatus]=useState('active');
  const [busy,setBusy]=useState(true), [error,setError]=useState(''), [message,setMessage]=useState('');
  const [profile,setProfile]=useState(null);
  async function run(work){
    setError('');setMessage('');setBusy(true);
    try{await work();}catch(e){setError(e.message);}finally{setBusy(false);}
  }
  async function load(){setRows((await request()).data);}
  useEffect(()=>{run(load);},[]);
  const visible=rows.filter(r=>(status==='all'||!!r.active===(status==='active'))&&fold([r.code,r.name,r.phone].join(' ')).includes(fold(search.trim())));
  function edit(row){
    run(async()=>{
      setProfile(row?await request('/'+row.id):{});
      document.getElementById('personnel')?.scrollIntoView({block:'start'});
    });
  }
  function save(event){
    event.preventDefault();
    const values=Object.fromEntries(new FormData(event.currentTarget));
    run(async()=>{
      await request(profile.id?'/'+profile.id:'',profile.id?'PUT':'POST',{
        ...values,version:profile.version,demo:values.demo==='on'
      });
      if(!profile.id){setStatus('active');setSearch('');}
      setProfile(null);setMessage(profile.id?'Đã cập nhật hồ sơ.':'Đã thêm nhân viên. Bạn có thể cấp tài khoản trong Phân quyền & Tài khoản.');
      await load();
    });
  }
  function changeStatus(row){
    const action=row.active?'Cho nghỉ việc và khóa tài khoản':'Khôi phục hồ sơ';
    if(!window.confirm(action+' của '+row.name+'? '+(row.active?'Các phiên đăng nhập sẽ kết thúc. Lịch sử được giữ lại.':'Tài khoản vẫn bị khóa đến khi Admin mở lại.')))return;
    run(async()=>{
      await request('/'+row.id+'/status','PATCH',{active:!row.active,version:row.version});
      setMessage(row.active?'Đã lưu hồ sơ vào mục Đã nghỉ việc.':'Đã khôi phục hồ sơ.');await load();
    });
  }
  return <section className="accounts-panel" id="personnel">
    <div className="panel-title-row" style={{flexWrap:'wrap',gap:12}}>
      <h2>Hồ sơ nhân viên</h2>
      {admin&&!profile&&<button disabled={busy} onClick={()=>edit(null)}>+ Thêm nhân viên</button>}
    </div>
    {error&&<p className="auth-error" role="alert">{error}</p>}
    {message&&<p className="auth-success" role="status">{message}</p>}
    {admin&&profile&&<>
      <h3>{profile.id?'Cập nhật hồ sơ':'Hồ sơ mới'}</h3>
      {profile.demo&&<p role="note">Cập nhật ngày sinh, ngày vào làm và CCCD trước khi bỏ chọn “Hồ sơ chưa xác minh”.</p>}
      <form className="account-form" key={profile.id||'new'} onSubmit={save} autoComplete="off">
        <label>Họ và tên<input name="name" required maxLength={120} defaultValue={profile.name} disabled={busy}/></label>
        <label>Ngày sinh<input type="date" name="birthDate" required defaultValue={profile.birthDate} disabled={busy}/></label>
        <label>Số điện thoại<input type="tel" name="phone" pattern="[+]?[0-9]{9,15}" placeholder="9–15 chữ số" defaultValue={profile.phone||''} disabled={busy}/></label>
        <label>CCCD<input type="text" name="nationalId" inputMode="numeric" required maxLength={12} pattern="[0-9]{12}" placeholder="12 chữ số" defaultValue={profile.nationalId} disabled={busy}/></label>
        <label>Ngày vào làm<input type="date" name="hireDate" required defaultValue={profile.hireDate} disabled={busy}/></label>
        {profile.demo&&<label><input type="checkbox" name="demo" defaultChecked disabled={busy}/> Hồ sơ chưa xác minh</label>}
        <button disabled={busy}>Lưu hồ sơ</button>
        <button className="btn-secondary" type="button" disabled={busy} onClick={()=>{setProfile(null);setError('');}}>Hủy</button>
      </form>
    </>}
    <div className="filter-bar">
      <label>Tìm nhân viên<input placeholder="Mã, họ tên hoặc điện thoại" value={search} onChange={e=>setSearch(e.target.value)}/></label>
      <label>Trạng thái<select value={status} onChange={e=>setStatus(e.target.value)}>
        <option value="active">Đang làm việc</option><option value="inactive">Đã nghỉ việc</option><option value="all">Tất cả</option>
      </select></label>
      <button className="btn-secondary" disabled={busy} onClick={()=>run(load)}>Tải lại</button>
      <span>{visible.length} nhân viên</span>
    </div>
    <div className="account-table"><table><thead><tr><th>Nhân viên</th><th>Điện thoại</th>{admin&&<th>Ngày vào làm</th>}<th>Nơi làm việc</th><th>Vai trò</th><th>Trạng thái</th>{admin&&<th>Thao tác</th>}</tr></thead>
    <tbody>{visible.map(row=><tr key={row.id}>
      <td><strong>{row.name}</strong><br/>{row.code}{row.demo&&<span className="dash-sim-pill">Chưa xác minh</span>}</td>
      <td>{row.phone||'—'}</td>{admin&&<td>{day(row.hireDate)}</td>}
      <td>{row.role==='Admin'?'Toàn hệ thống':row.role?.startsWith('Warehouse')?'Kho tổng':row.storeName||'Chưa phân công'}</td>
      <td>{roles[row.role]||'Chưa có tài khoản'}</td><td>{row.active?'Đang làm việc':'Đã nghỉ việc'}</td>
      {admin&&<td><div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
        <button className="btn-secondary" disabled={busy||!!profile} onClick={()=>edit(row)}>Hồ sơ</button>
        {row.role!=='Admin'&&<button className="btn-secondary" disabled={busy||!!profile} onClick={()=>changeStatus(row)}>{row.active?'Cho nghỉ việc':'Khôi phục'}</button>}
        {!row.role&&row.active&&<a href={'#/settings?employee='+row.id}>Cấp tài khoản</a>}
      </div></td>}
    </tr>)}</tbody></table>
    {!visible.length&&!error&&<p>{busy?'Đang tải…':'Không có nhân viên phù hợp.'}</p>}</div>
  </section>;
}
