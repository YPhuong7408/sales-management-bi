import Stocktake from './Stocktake.jsx';
import StockMovements from './StockMovements.jsx';
import SmartAlerts from './SmartAlerts.jsx';
import { expiryWarning, lotWarning } from './expiry.js';
import React, { useCallback, useEffect, useState } from 'react';

const permissionLabels = { Read: 'Xem tồn kho', Transfer: 'Duyệt và giao hàng kho tổng', Receive: 'Nhận hàng tại chi nhánh', Purchase: 'Lập phiếu nhập kho tổng' };
async function api(path, method = 'GET', body, signal) {
  const response = await fetch('/api' + path, {
    method, signal, headers: { 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.message || 'Không thể thực hiện thao tác.');
  return result;
}

function StockSettings({ row, onSaved, onClose }) {
  const [unit, setUnit] = useState(row.unit ?? '');
  const [minimum, setMinimum] = useState(row.minimum ?? 50);
  const [maximum, setMaximum] = useState(row.maximum ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function save(event) {
    event.preventDefault(); setBusy(true); setError('');
    try {
      if (!row.unit) await api(`/inventory/products/${row.productId}/unit`, 'PATCH', { unit });
      await api('/inventory/thresholds', 'PATCH', { warehouseId: row.warehouseId, productId: row.productId, minimum: Number(minimum), maximum: maximum === '' ? null : Number(maximum) });
      onSaved();
    } catch (failure) { setError(failure.message); } finally { setBusy(false); }
  }
  return <form className="customer-detail" onSubmit={save}><h3>Cấu hình {row.name} tại {row.warehouseName}</h3><div className="account-form">
    <label>Đơn vị quản lý<input required maxLength={30} value={unit} disabled={busy || Boolean(row.unit)} onChange={event => setUnit(event.target.value)} /></label>
    <label>Ngưỡng thấp<input required type="number" min="0" step="1" value={minimum} disabled={busy} onChange={event => setMinimum(event.target.value)} /></label>
    <label>Ngưỡng cao, để trống khi chưa cấu hình<input type="number" min={minimum} step="1" value={maximum} disabled={busy} onChange={event => setMaximum(event.target.value)} /></label>
  </div>{error && <p role="alert" className="auth-error">{error}</p>}<div className="warehouse-actions"><button disabled={busy}>Lưu cấu hình</button><button type="button" disabled={busy} onClick={onClose}>Đóng</button></div></form>;
}

function WarehouseSettings({ row, user, onSaved, onClose }) {
  const [name, setName] = useState(row.name);
  const [address, setAddress] = useState(row.address ?? '');
  const [permissions, setPermissions] = useState({ accounts: [], grants: [] });
  const [accountId, setAccount] = useState('');
  const [action, setAction] = useState('Read');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const reload = useCallback(() => api('/warehouses/permissions').then(setPermissions).catch(failure => setError(failure.message)), []);
  useEffect(() => { if (user.role === 'Admin') reload(); }, [reload, user.role]);
  async function execute(work) {
    setBusy(true); setError(''); setNotice('');
    try { await work(); setNotice('Đã lưu thay đổi.'); } catch (failure) { setError(failure.message); } finally { setBusy(false); }
  }
  return <section className="customer-detail"><h3>{row.code} · {row.name}</h3>
    <form onSubmit={event => { event.preventDefault(); execute(async () => { await api(`/warehouses/${row.id}`, 'PATCH', { name, address }); onSaved(); }); }}>
      <div className="account-form"><label>Tên kho<input required maxLength={150} value={name} disabled={busy} onChange={event => setName(event.target.value)} /></label><label>Địa chỉ<input maxLength={255} value={address} disabled={busy} onChange={event => setAddress(event.target.value)} /></label></div><button disabled={busy}>Lưu thông tin kho</button>
    </form>
    <h4>{row.type === 'Central' ? 'Phân công nhân viên kho tổng' : 'Quyền làm việc tại chi nhánh'}</h4>
    <p>{row.type === 'Central' ? 'Admin phân công người xem tồn, xử lý và giao hàng; quyền lập phiếu nhập kho tổng chỉ cấp cho tài khoản đã được phân công địa điểm kho tổng.' : 'Nhân viên và quản lý được tự gán nghiệp vụ tại chi nhánh của mình khi cấp tài khoản.'}</p>
    <form className="account-form" onSubmit={event => { event.preventDefault(); execute(async () => { await api(`/warehouses/${row.id}/permissions`, 'POST', { accountId: Number(accountId), action, enabled: true }); await reload(); }); }}>
      <label>Tài khoản<select required value={accountId} disabled={busy} onChange={event => setAccount(event.target.value)}><option value="">Chọn tài khoản</option>{permissions.accounts.filter(account => account.role !== 'Admin' && (action === 'Receive' ? account.storeId === row.storeId : action === 'Purchase' ? account.storeId == null : true)).map(account => <option key={account.id} value={account.id}>{account.name} · {account.role}</option>)}</select></label>
      <label>Quyền<select value={action} disabled={busy} onChange={event => { setAction(event.target.value); setAccount(''); }}><option value="Read">Xem tồn kho</option>{row.transfersReady && <option value={row.type === 'Central' ? 'Transfer' : 'Receive'}>{row.type === 'Central' ? permissionLabels.Transfer : permissionLabels.Receive}</option>}{row.type === 'Central' && <option value="Purchase">{permissionLabels.Purchase}</option>}</select></label><button disabled={busy}>Cấp quyền</button>
    </form>
    <ul>{permissions.grants.filter(grant => grant.warehouseId === row.id && ['Read','Transfer','Receive','Purchase'].includes(grant.action)).map(grant => <li key={`${grant.accountId}-${grant.action}`}>
      {permissions.accounts.find(account => account.id === grant.accountId)?.name ?? `Tài khoản ${grant.accountId}`} · {permissionLabels[grant.action]}{' '}
      <button disabled={busy} onClick={() => execute(async () => { await api(`/warehouses/${row.id}/permissions`, 'POST', { ...grant, enabled: false }); await reload(); })}>Thu hồi</button>
    </li>)}</ul>
    {error && <p role="alert" className="auth-error">{error}</p>}{notice && <p role="status" className="auth-success">{notice}</p>}
    <button disabled={busy} onClick={onClose}>Đóng</button>
  </section>;
}

export default function Warehouse({ mode, user }) {
  const [data, setData] = useState([]);
  const [total, setTotal] = useState(0);
  const [options, setOptions] = useState({ warehouses: [] });
  const [categories, setCategories] = useState([]);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('');
  const [warehouseId, setWarehouse] = useState('');
  const [categoryId, setCategory] = useState('');
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [editor, setEditor] = useState(null);
  const [lots, setLots] = useState(null);
  const [stocktaking,setStocktaking]=useState(false);
  const [smartMode,setSmartMode]=useState(() => window.location.hash.includes('smart=1'));
  const [movementRow, setMovementRow] = useState(null);
  const refresh = () => setRevision(value => value + 1);
  function saved(message) { setEditor(null); setNotice(message); refresh(); }
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError('');
    const timer = setTimeout(async () => {
      try {
        const query = new URLSearchParams({ search, page, pageSize: 20 });
        if (mode === 'inventory') { query.set('alert', filter); if (warehouseId) query.set('warehouseId', warehouseId); if (categoryId) query.set('categoryId', categoryId); }
        const [result, lookups] = mode === 'warehouses'
          ? await (async () => { const rows = await api('/warehouses', 'GET', undefined, controller.signal); return [rows, rows]; })()
          : await Promise.all([
            api(`/inventory?${query}`, 'GET', undefined, controller.signal),
            api('/warehouses', 'GET', undefined, controller.signal),
          ]);
        if (controller.signal.aborted) return;
        setData(result.data); setTotal(result.total ?? result.data.length);
        setOptions({ warehouses: lookups.data });
        if (mode === 'inventory') {
          const groups = await api('/categories', 'GET', undefined, controller.signal);
          if (!controller.signal.aborted) setCategories(groups.data);
        }
      } catch (failure) { if (failure.name !== 'AbortError') { setError(failure.message); setData([]); } }
      finally { if (!controller.signal.aborted) setLoading(false); }
    }, 200);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [mode, search, filter, warehouseId, categoryId, page, revision]);
  async function openLots(row) {
    setBusy(true); setError('');
    try { setLots({ row, data: (await api('/inventory/lots?' + new URLSearchParams({ warehouseId: row.warehouseId, productId: row.productId }))).data }); }
    catch (failure) { setError(failure.message); } finally { setBusy(false); }
  }
  if(mode==='inventory'&&stocktaking)return <Stocktake user={user} onClose={()=>{setStocktaking(false);refresh();}}/>;
  if(mode==='inventory'&&smartMode)return <SmartAlerts user={user} onClose={()=>{setSmartMode(false);refresh();}}/>;
  return <div className="accounts-panel warehouse-panel">
    <div className="warehouse-actions">
      {mode==='inventory'&&<button onClick={()=>setSmartMode(true)}>🔔 Cảnh báo thông minh (3 chế độ)</button>}
      {mode==='inventory'&&<button onClick={()=>setStocktaking(true)}>Kiểm kê / điều chỉnh tồn</button>}
      <button disabled={busy || loading} onClick={refresh}>Tải lại</button>
    </div>
    {notice && <p className="auth-success" role="status">{notice}</p>}
    {error && <p className="auth-error" role="alert">{error}</p>}
    {loading && <p role="status">Đang tải dữ liệu…</p>}
    {editor && mode === 'warehouses' && <WarehouseSettings key={editor.id} row={editor} user={user} onClose={() => { setEditor(null); refresh(); }} onSaved={refresh} />}
    {editor && mode === 'inventory' && <StockSettings key={`${editor.warehouseId}-${editor.productId}`} row={editor} onClose={() => setEditor(null)} onSaved={() => saved('Đã lưu đơn vị và ngưỡng cảnh báo.')} />}
    {mode !== 'warehouses' && <div className="account-form">
      <label>Tìm kiếm<input value={search} maxLength={160} onChange={event => { setSearch(event.target.value); setPage(1); }} /></label>
      {mode === 'inventory' && <>
        <label>Kho<select disabled={user.role !== 'Admin' && options.warehouses.length <= 1} value={warehouseId} onChange={event => { setWarehouse(event.target.value); setPage(1); }}><option value="">Tất cả kho được phép</option>{options.warehouses.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
        <label>Danh mục<select value={categoryId} onChange={event => { setCategory(event.target.value); setPage(1); }}><option value="">Tất cả loại sản phẩm</option>{categories.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
        <label>Cảnh báo<select value={filter} onChange={event => { setFilter(event.target.value); setPage(1); }}><option value="">Tất cả</option><option value="low">Dưới ngưỡng thấp</option><option value="high">Vượt ngưỡng cao</option><option value="unconfigured">Chưa cấu hình</option><option value="expiring">Sắp hết hạn (0–7 ngày)</option><option value="expired">Đã hết hạn</option></select></label>
      </>}
    </div>}
    {!loading && !error && <div className="account-table"><table>
      {mode === 'warehouses' && <><thead><tr><th>Mã kho</th><th>Tên kho</th><th>Loại</th><th>Địa chỉ</th>{user.role === 'Admin' && <th>Thao tác</th>}</tr></thead><tbody>{data.map(row => <tr key={row.id}><td>{row.code}</td><td>{row.name}</td><td>{row.type === 'Central' ? 'Kho tổng' : 'Kho chi nhánh'}</td><td>{row.address || 'Chưa cung cấp'}</td>{user.role === 'Admin' && <td><button onClick={() => setEditor(row)}>Thông tin / quyền kho</button></td>}</tr>)}</tbody></>}
      {mode === 'inventory' && <><thead><tr><th>Kho / sản phẩm</th><th>Đơn vị</th><th>Ghi sổ</th><th>Giữ chỗ</th><th>Đang giao</th><th>Khả dụng</th><th>Còn hạn xuất</th><th>Cảnh báo</th><th>Thao tác</th></tr></thead><tbody>{data.map(row => <tr key={`${row.warehouseId}-${row.productId}`} className={expiryWarning(row) ? 'expiry-alert-row' : undefined}>
        <td>{row.warehouseName}<br />{row.sku} · {row.name}</td><td>{row.unit || 'Chưa có'}</td><td>{row.stock}</td><td>{row.reserved}</td><td>{row.shipping}</td><td>{row.available}</td><td>{row.usable}</td>
        <td>{expiryWarning(row) && <strong className="expiry-alert">{expiryWarning(row)}</strong>}{!row.configured ? 'Chưa cấu hình' : row.available < row.minimum ? `Thấp hơn ${row.minimum}` : row.maximum !== null && row.available > row.maximum ? `Vượt ${row.maximum}` : 'Trong ngưỡng'}</td>
        <td><div className="warehouse-actions"><button disabled={busy} onClick={() => openLots(row)}>Xem lô</button><button onClick={() => setMovementRow(row)}>Lịch sử nhập – xuất</button>{(user.role === 'Admin' || (user.role === 'StoreManager' && row.storeId === user.storeId && row.unit) || (user.role === 'WarehouseManager' && row.warehouseId === user.warehouseId && row.unit)) && <button onClick={() => setEditor(row)}>Cấu hình ngưỡng</button>}</div></td>
      </tr>)}</tbody></>}
    </table>{!data.length && <p>Chưa có dữ liệu phù hợp.</p>}</div>}
    {mode === 'inventory' && !error && <div className="warehouse-actions"><button disabled={loading || page === 1} onClick={() => setPage(value => value - 1)}>Trước</button><span>Trang {page} · {total} kết quả</span><button disabled={loading || page * 20 >= total} onClick={() => setPage(value => value + 1)}>Sau</button></div>}
    {movementRow && <StockMovements key={`${movementRow.warehouseId}-${movementRow.productId}`} row={movementRow} onClose={() => setMovementRow(null)} />}
    {lots && <section className="customer-detail"><h3>Lô {lots.row.name} · {lots.row.warehouseName}</h3><div className="account-table"><table><thead><tr><th>Mã lô quản lý</th><th>Tồn</th><th>Hạn dùng / cảnh báo</th><th>Chứng từ nguồn gốc</th></tr></thead><tbody>{lots.data.map(lot => <tr key={lot.id} className={lotWarning(lot) ? 'expiry-alert-row' : undefined}><td>{lot.code}</td><td>{lot.quantity} {lot.unit}</td><td>{lot.expiry}{lotWarning(lot) && <strong className="expiry-alert">{lotWarning(lot)}</strong>}</td><td>{lot.sourceDocument}</td></tr>)}</tbody></table>{!lots.data.length && <p>Chưa có lô hàng tại kho này.</p>}</div><button onClick={() => setLots(null)}>Đóng danh sách lô</button></section>}
  </div>;
}

