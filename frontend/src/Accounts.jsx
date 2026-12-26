import React, { useEffect, useState } from 'react';
import {WorkLocationPanel} from './SupplyWorkflow.jsx';
async function api(path = '', options = {}) {
  const response = await fetch(`/api/accounts${path}`, { credentials: 'same-origin',
    ...options, headers: { 'Content-Type': 'application/json' } });
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || 'Không thể tải dữ liệu tài khoản.');
  return data;
}
const fold = s => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replaceAll('đ','d');
export default function Accounts() {
  const [rows, setRows] = useState([]);
  const [people,setPeople] = useState([]);
  const [query,setQuery] = useState('');
  const [selected,setSelected] = useState(()=>new URLSearchParams(window.location.hash.split('?')[1]).get('employee')||'');
  const person = people.find(p=>String(p.id)===selected);
  const existing = rows.find(r=>r.employeeId===person?.id);
  const matches = people.filter(p=>fold(p.name+' '+p.code).includes(fold(query.trim())));
  const [stores, setStores] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [search, setSearch] = useState('');
  const [showStoreForm, setShowStoreForm] = useState(false);
  const [newRole, setNewRole] = useState('Staff');
  async function load() {
    setLoading(true);
    setError('');
    try {
      const [list, branches, profiles] = await Promise.all([api(), api('/stores'), fetch('/api/employees').then(async res=>{
        if(!res.ok) throw new Error('Không tải được danh sách nhân viên.');
        return res.json();
      })]);
      setPeople(profiles.data.filter(p=>p.active));
      setRows(list.data); setStores(branches.data);
    } catch (err) { setError(err.message); }
    finally { setLoading(false); }
  }
  useEffect(() => { load(); }, []);
  async function create(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    if (values.get('role') === 'Admin' && !window.confirm('Tài khoản Admin có toàn quyền hệ thống. Xác nhận cấp tài khoản Admin?')) return;
    const centralSelected = ['WarehouseManager', 'WarehouseStaff'].includes(values.get('role'));
    setBusy(true); setError(''); setMessage('');
    try {
      const result = await api('', { method: 'POST', body: JSON.stringify({
        employeeId: person.id, email: values.get('email'),
        storeId: centralSelected || values.get('role') === 'Admin' ? null : (values.get('storeId') ? Number(values.get('storeId')) : null),
        password: values.get('password'), role: values.get('role'),
      }) });
      form.reset(); setSelected(''); setQuery(''); setNewRole('Staff'); setMessage(result.message); await load();
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  async function createStore(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    setBusy(true); setError(''); setMessage('');
    try {
      const result = await api('/stores', { method: 'POST', body: JSON.stringify({ name: values.get('name'), address: values.get('address') }) });
      form.reset(); setShowStoreForm(false); setMessage(result.message); await load();
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  async function update(row, changes) {
    if (!window.confirm(`Xác nhận cập nhật tài khoản ${row.email || row.name}? Các phiên đăng nhập hiện tại sẽ bị thu hồi.`)) return;
    setBusy(true); setError(''); setMessage('');
    try {
      const result = await api(`/${row.id}`, { method: 'PATCH', body: JSON.stringify(changes) });
      setMessage(result.message); await load();
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  const filtered = rows.filter(row => existing ? row.id===existing.id : `${row.name} ${row.email ?? ''}`.toLocaleLowerCase('vi').includes(search.toLocaleLowerCase('vi')));
  return <section className="accounts-panel">

    <h2>Cấp tài khoản cho nhân viên</h2>
    <p>Cấp tài khoản cho Khối chi nhánh (Nhân viên / Quản lý cửa hàng), Khối kho tổng (Nhân viên / Quản lý kho tổng) hoặc Admin. Nhân viên và Quản lý kho tổng tự động gắn Kho tổng; Nhân viên và Quản lý cửa hàng gắn theo chi nhánh được chọn.</p>
    {error && <p className="auth-error" role="alert">{error}</p>}
    {message && <p className="auth-success" role="status">{message}</p>}
    <div className="filter-bar">
      <label>Tìm nhân viên<input type="search" placeholder="Họ tên hoặc mã nhân viên" value={query} disabled={busy}
        onChange={e=>{setQuery(e.target.value);setSelected('');setSearch('');}}/></label>
      <label>Chọn hồ sơ nhân viên<select disabled={busy||loading} value={selected} onChange={e=>{setSelected(e.target.value);setSearch('');setMessage('');setError('');setNewRole('Staff');}}>
        <option value="">Chọn nhân viên ({matches.length})</option>
        {matches.map(p=><option key={p.id} value={p.id}>{p.name} · {p.code} · {p.role?'Đã cấp':'Chưa cấp'}</option>)}
      </select></label>
      <a href="#/employees">+ Thêm nhân viên</a>
    </div>
    {!loading&&!matches.length&&<p>Không tìm thấy hồ sơ đang làm việc.</p>}
    {!loading&&!person&&<p>{people.filter(p=>!p.role).length} nhân viên chưa có tài khoản. Chọn hồ sơ để cấp mới hoặc quản lý quyền đã cấp.</p>}
    {existing&&<p role="status"><strong>{person.name}</strong> đã có tài khoản. Bạn có thể quản lý quyền và nơi làm việc trong bảng bên dưới. <button className="btn-secondary" onClick={()=>{setQuery('');setSelected('');}}>Xem tất cả</button></p>}
    {person&&!existing&&<form className="account-form" key={selected} onSubmit={create}>
      <label>Email đăng nhập<input name="email" type="email" autoComplete="off" maxLength={254} required disabled={busy} /></label>
      <label>Mật khẩu ban đầu<input name="password" type="password" autoComplete="new-password" minLength={12} maxLength={128} required disabled={busy} /></label>
      <label>Vị trí / quyền<select name="role" value={newRole} onChange={event => setNewRole(event.target.value)} disabled={busy}>
        <option value="Staff">Nhân viên cửa hàng</option>
        <option value="StoreManager">Quản lý cửa hàng</option>
        <option value="WarehouseStaff">Nhân viên kho tổng</option>
        <option value="WarehouseManager">Quản lý kho tổng</option>
        <option value="Admin">Admin — toàn hệ thống</option>
      </select></label>
      {newRole==='Admin' ? <p>Phạm vi toàn hệ thống</p> : ['WarehouseManager', 'WarehouseStaff'].includes(newRole)
        ? <p className="muted">Địa điểm làm việc: Tự động gắn Kho tổng</p>
        : <label>Chi nhánh<select name="storeId" defaultValue={person.storeId||''} required disabled={busy || loading || !stores.length}><option value="">Chọn chi nhánh</option>
            {stores.map(store => <option key={store.id} value={store.id}>{store.name}</option>)}</select></label>}
      <button type="submit" disabled={busy || loading || (!['Admin', 'WarehouseManager', 'WarehouseStaff'].includes(newRole) && !stores.length)}>{busy ? 'Đang xử lý...' : 'Cấp tài khoản'}</button>
    </form>}
    <button type="button" disabled={busy} onClick={() => setShowStoreForm(!showStoreForm)}>{showStoreForm ? 'Đóng form chi nhánh' : 'Thêm chi nhánh'}</button>
    {showStoreForm && <form className="account-form" onSubmit={createStore}>
      <label>Tên chi nhánh<input name="name" maxLength={150} required disabled={busy} /></label>
      <label>Địa chỉ<input name="address" maxLength={255} disabled={busy} /></label>
      <button type="submit" disabled={busy}>{busy ? 'Đang lưu...' : 'Lưu chi nhánh'}</button>
    </form>}
    {!loading && !error && !stores.length && <p>Chưa có chi nhánh. Bấm Thêm chi nhánh để tạo trước khi cấp tài khoản.</p>}
    {!existing&&<label>Tìm tài khoản theo tên hoặc email<input value={search} onChange={event => setSearch(event.target.value)} /></label>}
    {loading ? <p role="status">Đang tải tài khoản...</p> : <div className="account-table"><table>
      <thead><tr><th>Nhân viên / email</th><th>Cửa hàng</th><th>Vai trò</th><th>Trạng thái</th><th>Thao tác</th></tr></thead>
      <tbody>{filtered.map(row => <tr key={row.id}>
        <td>{row.name}<br /><span className="muted">{row.email || 'Chưa có email'}</span>{row.permanentAdmin && <strong className="root-badge">Admin thường trực · được bảo vệ</strong>}</td>
        <td>{row.role === 'Admin' ? 'Toàn hệ thống' : ['WarehouseManager', 'WarehouseStaff'].includes(row.role) ? (row.storeName || 'Kho tổng') : <select aria-label={`Chi nhánh của ${row.name}`} value={row.storeId ?? ''} disabled={busy}
          onChange={event => update(row, { storeId: Number(event.target.value) })}><option value="" disabled>Chưa phân công</option>
          {stores.map(store => <option key={store.id} value={store.id}>{store.name}</option>)}</select>}</td>
        <td>{row.role === 'Admin' ? 'Admin' : <select aria-label={`Vai trò của ${row.name}`} value={row.role} disabled={busy || row.permanentAdmin}
          onChange={event => {
            const nextRole = event.target.value;
            const toCentral = ['WarehouseManager', 'WarehouseStaff'].includes(nextRole);
            const payload = toCentral ? { role: nextRole, storeId: null } : (nextRole !== 'Admin' && !row.storeId && stores[0] ? { role: nextRole, storeId: stores[0].id } : { role: nextRole });
            update(row, payload);
          }}><option value="Staff">Nhân viên cửa hàng</option><option value="StoreManager">Quản lý cửa hàng</option><option value="WarehouseStaff">Nhân viên kho tổng</option><option value="WarehouseManager">Quản lý kho tổng</option><option value="Admin">Admin — toàn hệ thống</option></select>}</td>
        <td>{row.active ? 'Hoạt động' : 'Đã khóa'}</td>
        <td>{row.permanentAdmin || row.role === 'Admin' ? 'Được bảo vệ' : <button type="button" disabled={busy} onClick={() => update(row, { active: !row.active })}>{row.active ? 'Khóa' : 'Mở khóa'}</button>}</td>
      </tr>)}</tbody>
    </table>{!error && !filtered.length && <p>{rows.length ? 'Không có tài khoản khớp tìm kiếm.' : 'Chưa có dữ liệu tài khoản.'}</p>}</div>}
    <details><summary>Phân công địa điểm làm việc nâng cao</summary><WorkLocationPanel key={rows.length}/></details>
  </section>;
}
