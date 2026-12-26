import React, { useEffect, useMemo, useRef, useState } from 'react';

const newKey = () => crypto.randomUUID().replaceAll('-', '').slice(0, 24);
const api = async (path, method = 'GET', body, signal) => {
  const response = await fetch(`/api/purchases${path}`, { method, signal, headers: { 'Content-Type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || 'Không thể tải hoặc lưu phiếu nhập kho tổng.');
  return data;
};
const dateValue = date => new Date(date).toISOString().slice(0, 10);
const formatDate = value => value ? new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date(value)) : '—';
const money = value => new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 }).format(Number(value || 0));
const statusLabel = { Draft: 'Nháp', Confirmed: 'Đã nhập kho', Cancelled: 'Đã hủy' };

export default function CentralIntake({ user }) {
  const [options, setOptions] = useState({ warehouses: [], employees: [], products: [] });
  const [rows, setRows] = useState([]);
  const [selected, setSelected] = useState(null);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [warehouseId, setWarehouseId] = useState('');
  const [employeeId, setEmployeeId] = useState('');
  const [items, setItems] = useState([]);
  const [manufacturedAt, setManufacturedAt] = useState(dateValue(new Date()));
  const [expiry, setExpiry] = useState(() => { const date = new Date(); date.setFullYear(date.getFullYear() + 1); return dateValue(date); });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const saveKey = useRef(newKey());
  const finishKey = useRef(newKey());
  const isAdmin = user.role === 'Admin';
  const categories = useMemo(() => [...new Set(options.products.map(row => row.category).filter(Boolean))].sort(), [options.products]);
  const filtered = useMemo(() => options.products.filter(row =>
    (!category || row.category === category) &&
    (!search || `${row.name} ${row.sku}`.toLocaleLowerCase('vi').includes(search.toLocaleLowerCase('vi')))),
  [options.products, category, search]);

  async function load(signal) {
    setLoading(true); setError('');
    try {
      const [catalog, receiptList] = await Promise.all([api('/options', 'GET', undefined, signal), api('', 'GET', undefined, signal)]);
      if (signal?.aborted) return;
      setOptions(catalog); setRows(receiptList.data);
      if (!warehouseId && catalog.warehouses[0]) setWarehouseId(String(catalog.warehouses[0].id));
      if (!employeeId && catalog.employees.length === 1) setEmployeeId(String(catalog.employees[0].id));
    } catch (failure) { if (failure.name !== 'AbortError') setError(failure.message); }
    finally { if (!signal?.aborted) setLoading(false); }
  }
  useEffect(() => { const controller = new AbortController(); load(controller.signal); return () => controller.abort(); }, []);

  function addProduct(product) {
    setItems(current => current.some(row => row.productId === product.id)
      ? current.map(row => row.productId === product.id ? { ...row, quantity: row.quantity + 1 } : row)
      : [...current, { productId: product.id, sku: product.sku, name: product.name, unit: product.unit, quantity: 1, cost: '', manufacturedAt, expiry }]);
  }
  function updateItem(id, key, value) { setItems(current => current.map(row => row.productId === id ? { ...row, [key]: value } : row)); }
  async function save(event) {
    event.preventDefault(); setBusy(true); setError(''); setMessage('');
    try {
      const result = await api('', 'POST', { warehouseId: Number(warehouseId), employeeId: isAdmin ? Number(employeeId) : null, key: saveKey.current, items: items.map(row => ({ productId: row.productId, quantity: Number(row.quantity), cost: Number(row.cost), manufacturedAt: row.manufacturedAt, expiry: row.expiry })) });
      setSelected(result.data); setRows(current => [result.data, ...current.filter(row => row.id !== result.data.id)]); setItems([]); setMessage('Đã lập phiếu nháp. Xác nhận phiếu để cộng tồn kho tổng.');
      saveKey.current = newKey();
    } catch (failure) { setError(failure.message); } finally { setBusy(false); }
  }
  async function finish(cancel = false) {
    if (!selected) return;
    setBusy(true); setError(''); setMessage('');
    try {
      const result = await api(`/${selected.id}/${cancel ? 'cancel' : 'confirm'}`, 'POST', { version: selected.version, key: finishKey.current });
      setSelected(result.data); setRows(current => current.map(row => row.id === result.data.id ? result.data : row));
      setMessage(cancel ? 'Đã hủy phiếu nháp.' : 'Đã xác nhận nhập kho. Tồn kho và lô hàng đã được cập nhật.');
      finishKey.current = newKey();
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }

  return <section className="customer-detail">
    <h3>Nhập hàng vào kho tổng</h3>
    <p>Nguồn hàng: Vinamilk. Nhân viên kho kiểm đếm và lập phiếu; quản lý kho tổng xác nhận. Tồn chỉ tăng theo hàng thực nhận sau khi được xác nhận.</p>
    {error && <p role="alert" className="auth-error">{error}</p>}{message && <p role="status">{message}</p>}
    <div className="warehouse-actions"><button onClick={() => { setSelected(null); setMessage(''); setError(''); }}>Lập phiếu nhập</button><button onClick={() => { setSelected(null); load(); }}>Làm mới danh sách</button></div>
    {selected ? <article>
      <h4>Phiếu {selected.code}</h4>
      <p>Kho: {selected.warehouseName} · Nhân viên lập: {selected.employeeName} · Ngày lập: {formatDate(selected.createdAt)} · Người xác nhận: {selected.confirmerName || 'Chưa xác nhận'} · Ngày xác nhận: {formatDate(selected.confirmedAt)} · Trạng thái: {statusLabel[selected.status] || selected.status}</p>
      <div className="table-scroll"><table><thead><tr><th>Mã hàng</th><th>Sản phẩm</th><th>Số lượng</th><th>Giá vốn</th><th>Ngày sản xuất</th><th>Hạn dùng</th><th>Thành tiền</th></tr></thead><tbody>{selected.items.map(row => <tr key={row.id}><td>{row.sku}</td><td>{row.name}</td><td>{row.quantity} {row.unit}</td><td>{money(row.cost)}</td><td>{formatDate(row.manufacturedAt)}</td><td>{formatDate(row.expiry)}</td><td>{money(row.total)}</td></tr>)}</tbody></table></div>
      <p><strong>Tổng giá trị: {money(selected.total)}</strong></p>
      {selected.status === 'Draft' && (user.role === 'WarehouseManager' || isAdmin) && <div className="warehouse-actions"><button disabled={busy} onClick={() => finish()}>Xác nhận nhập kho</button><button disabled={busy} onClick={() => finish(true)}>Hủy phiếu</button></div>}
      {selected.status === 'Draft' && user.role !== 'WarehouseManager' && !isAdmin && <p>Phiếu đang chờ quản lý kho tổng xác nhận; người lập không thể tự duyệt.</p>}
    </article> : <form onSubmit={save}>
      <div className="account-form">
        <label>Kho tổng<select required value={warehouseId} disabled={busy} onChange={event => setWarehouseId(event.target.value)}><option value="">Chọn kho tổng</option>{options.warehouses.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
        {isAdmin && <label>Nhân viên lập phiếu<select required value={employeeId} disabled={busy} onChange={event => setEmployeeId(event.target.value)}><option value="">Chọn nhân viên kho tổng</option>{options.employees.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>}
        {!isAdmin && <p>Người lập phiếu: {user.name}</p>}
        <label>Ngày sản xuất mặc định<input type="date" value={manufacturedAt} onChange={event => { setManufacturedAt(event.target.value); setItems(current => current.map(row => ({ ...row, manufacturedAt: event.target.value }))); }} /></label>
        <label>Hạn sử dụng mặc định<input required type="date" value={expiry} onChange={event => { setExpiry(event.target.value); setItems(current => current.map(row => ({ ...row, expiry: event.target.value }))); }} /></label>
        <label>Loại sản phẩm<select value={category} onChange={event => setCategory(event.target.value)}><option value="">Tất cả loại</option>{categories.map(name => <option key={name}>{name}</option>)}</select></label>
        <label>Tìm tên hoặc mã sản phẩm<input value={search} onChange={event => setSearch(event.target.value)} /></label>
      </div>
      <div className="table-scroll"><table><thead><tr><th>Mã</th><th>Sản phẩm</th><th>Đơn vị</th><th>Thao tác</th></tr></thead><tbody>{filtered.slice(0, 30).map(row => <tr key={row.id}><td>{row.sku}</td><td>{row.name}<small>{row.category}</small></td><td>{row.unit}</td><td><button type="button" disabled={busy} onClick={() => addProduct(row)}>Thêm</button></td></tr>)}</tbody></table></div>
      {filtered.length > 30 && <p>Đang hiển thị 30 kết quả đầu, hãy nhập thêm từ khóa để lọc.</p>}
      {items.length > 0 && <><h4>Các mặt hàng nhập ({items.length}/50)</h4><div className="table-scroll"><table><thead><tr><th>Sản phẩm</th><th>Số lượng</th><th>Giá vốn/đơn vị</th><th>Ngày sản xuất</th><th>Hạn dùng</th><th></th></tr></thead><tbody>{items.map(row => <tr key={row.productId}><td>{row.name}<small>{row.sku} · {row.unit}</small></td><td><input aria-label={`Số lượng ${row.name}`} type="number" min="1" max="1000000" required value={row.quantity} onChange={event => updateItem(row.productId, 'quantity', event.target.value)} /></td><td><input aria-label={`Giá vốn ${row.name}`} type="number" min="0" step="0.01" required value={row.cost} onChange={event => updateItem(row.productId, 'cost', event.target.value)} /></td><td><input aria-label={`Ngày sản xuất ${row.name}`} type="date" value={row.manufacturedAt} onChange={event => updateItem(row.productId, 'manufacturedAt', event.target.value)} /></td><td><input aria-label={`Hạn dùng ${row.name}`} type="date" required value={row.expiry} onChange={event => updateItem(row.productId, 'expiry', event.target.value)} /></td><td><button type="button" onClick={() => setItems(current => current.filter(item => item.productId !== row.productId))}>Bỏ</button></td></tr>)}</tbody></table></div><button disabled={busy || !warehouseId || (isAdmin && !employeeId)}>Lưu phiếu nháp</button></>}
    </form>}
    <h4>Phiếu nhập kho tổng gần đây</h4>
    {loading ? <p>Đang tải…</p> : rows.length ? <div className="table-scroll"><table><thead><tr><th>Số phiếu</th><th>Nhân viên lập</th><th>Ngày lập</th><th>Số dòng</th><th>Tổng tiền</th><th>Trạng thái</th><th></th></tr></thead><tbody>{rows.map(row => <tr key={row.id}><td>{row.code}</td><td>{row.employeeName}</td><td>{formatDate(row.createdAt)}</td><td>{row.lineCount}</td><td>{money(row.total)}</td><td>{statusLabel[row.status] || row.status}</td><td><button onClick={async () => { setError(''); try { setSelected((await api(`/${row.id}`)).data); } catch (failure) { setError(failure.message); } }}>Xem phiếu</button></td></tr>)}</tbody></table></div> : <p>Chưa có phiếu nhập kho tổng.</p>}
  </section>;
}
