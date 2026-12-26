import React, { useEffect, useState } from 'react';
import { formatMoney } from './money.js';

const labels = {
  Draft: 'Nháp', Submitted: 'Đã gửi', Approved: 'Đã duyệt, giữ chỗ', Fulfilled: 'Đã cấp đủ', Rejected: 'Từ chối',
  Shipping: 'Đang giao', Incident: 'Có sự cố', Received: 'Đã nhận đủ', Cancelled: 'Đã hủy',
};
const actionLabels = { submit: 'Gửi yêu cầu', reject: 'Từ chối yêu cầu', cancel: 'Hủy chứng từ', create: 'Lập phiếu chuyển',
  approve: 'Duyệt và giữ chỗ', dispatch: 'Xác nhận giao hàng', receive: 'Xác nhận đã nhận đủ', incidents: 'Ghi nhận sự cố', resolve: 'Ghi kết quả xử lý, kiểm nhận lại' };
const historyLabels = { Save: 'Lưu nháp', Submit: 'Gửi yêu cầu', Reject: 'Từ chối', Cancel: 'Hủy', Create: 'Lập phiếu chuyển',
  Approve: 'Duyệt giữ chỗ', Dispatch: 'Giao hàng', Receive: 'Nhận đủ', Incident: 'Báo sự cố', Resolve: 'Xử lý sự cố' };
const newKey = () => crypto.randomUUID().replaceAll('-', '').slice(0, 24);
async function api(path, method = 'GET', body, signal) {
  const response = await fetch('/api' + path, { method, signal, headers: { 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const result = await response.json();
  if (!response.ok) throw new Error(result.message || 'Không thể tải hoặc lưu chứng từ.');
  return result;
}
function localTime(value) {
  return new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date(value));
}

function RequestForm({ initial, options, user, onClose, onSaved }) {
  const destinations = options.warehouses.filter(row => row.type === 'Branch' && row.canRequest && (user.role === 'Admin' || row.storeId === user.storeId));
  const [warehouseId, setWarehouse] = useState(initial?.warehouseId ?? destinations[0]?.id ?? '');
  const [employeeId, setEmployee] = useState(initial?.employeeId ?? '');
  const [note, setNote] = useState(initial?.note ?? '');
  const [items, setItems] = useState(initial?.items ?? []);
  const [clientToken] = useState(newKey);
  const [search, setSearch] = useState('');
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [categoryId, setCategory] = useState('');
  const [page, setProductPage] = useState(1);
  const [totalProducts, setTotalProducts] = useState(0);
  const [openedAt] = useState(() => new Date().toISOString());
  useEffect(() => {
    const controller = new AbortController();
    api('/categories', 'GET', undefined, controller.signal).then(result => setCategories(result.data))
      .catch(failure => { if (failure.name !== 'AbortError') setError(failure.message); });
    return () => controller.abort();
  }, []);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const destination = destinations.find(row => row.id === Number(warehouseId));
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setProducts([]); setTotalProducts(0);
    const timer = setTimeout(() => api('/products?' + new URLSearchParams({ search, active: '1', pageSize: 15, page, ...(categoryId ? { categoryId } : {}) }), 'GET', undefined, controller.signal)
      .then(result => { if (!controller.signal.aborted) { setProducts(result.data); setTotalProducts(result.pagination.total); } })
      .catch(failure => { if (failure.name !== 'AbortError') setError(failure.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); }), 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [search, categoryId, page]);
  async function save(event) {
    event.preventDefault(); setBusy(true); setError('');
    try {
      const result = await api(initial ? `/stock-requests/${initial.id}` : '/stock-requests', initial ? 'PATCH' : 'POST', {
        warehouseId: Number(warehouseId), employeeId: user.role === 'Admin' ? Number(employeeId) : null, clientToken,
        ...(initial ? { version: initial.version } : {}), note,
        items: items.map(item => ({ productId: item.productId, quantity: Number(item.quantity) })),
      });
      onSaved(result.data);
    } catch (failure) { setError(failure.message); } finally { setBusy(false); }
  }
  function add(product) {
    setItems(current => current.some(item => item.productId === product.id)
      ? current.map(item => item.productId === product.id ? { ...item, quantity: Number(item.quantity) + 1 } : item)
      : [...current, { productId: product.id, name: product.name, category: product.category, unit: product.unit, quantity: 1 }]);
  }
  return <form className="customer-detail" onSubmit={save}><h3>{initial ? `Sửa ${initial.code}` : 'Lập phiếu nhập hàng cho chi nhánh'}</h3>
    <p><strong>Nguồn hàng: Kho tổng.</strong> Chi nhánh tạo yêu cầu cấp hàng và xác nhận số hàng thực nhận.</p>
    <div className="account-form">
      <label>Ngày lập phiếu<input readOnly value={localTime(initial?.createdAt ?? openedAt)} /><small>Ngày chính thức được hệ thống ghi nhận khi tạo phiếu.</small></label>
      <label>Chi nhánh cần nhập hàng<select required value={warehouseId} disabled={busy || Boolean(initial) || user.role !== 'Admin'} onChange={event => { setWarehouse(event.target.value); setEmployee(''); }}><option value="">Chọn kho chi nhánh</option>{destinations.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
      {user.role === 'Admin' ? <label>Nhân viên lập phiếu<select required value={employeeId} disabled={busy} onChange={event => setEmployee(event.target.value)}><option value="">Chọn nhân viên tại chi nhánh</option>{options.employees.filter(row => row.storeId === destination?.storeId).map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label> : <p>Người thực hiện {user.name}</p>}
      <label>Ghi chú<textarea maxLength={500} value={note} disabled={busy} onChange={event => setNote(event.target.value)} /></label>
      <label>Loại hàng<select value={categoryId} disabled={busy} onChange={event => { setCategory(event.target.value); setProductPage(1); }}><option value="">Tất cả loại hàng</option>{categories.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
      <label>Tìm sản phẩm theo tên/mã<input maxLength={160} value={search} disabled={busy} onChange={event => { setSearch(event.target.value); setProductPage(1); }} /></label>
    </div>
    {loading && <p role="status">Đang tìm sản phẩm…</p>}
    <div className="account-table customer-preview"><table><thead><tr><th>Sản phẩm</th><th>Đơn vị</th><th>Thao tác</th></tr></thead><tbody>{products.map(product => <tr key={product.id}><td>{product.sku} · {product.name}</td><td>{product.unit || 'Chưa có đơn vị'}</td><td><button type="button" disabled={busy || !product.unit || items.length >= 50} onClick={() => add(product)}>Thêm sản phẩm</button></td></tr>)}</tbody></table></div>
    {!loading && !products.length && <p>Không có sản phẩm phù hợp.</p>}
    <div className="warehouse-actions"><button type="button" disabled={busy || loading || page === 1} onClick={() => setProductPage(value => value - 1)}>Trang sản phẩm trước</button><span>Trang {page} · {totalProducts} sản phẩm</span><button type="button" disabled={busy || loading || page * 15 >= totalProducts} onClick={() => setProductPage(value => value + 1)}>Trang sản phẩm sau</button></div>
    <div className="account-table"><table><thead><tr><th>Sản phẩm</th><th>Đơn vị</th><th>Số lượng cần nhập</th><th>Thao tác</th></tr></thead><tbody>{items.map(item => <tr key={item.productId}><td>{item.name}</td><td>{item.unit}</td><td><input aria-label={`Số lượng yêu cầu ${item.name}`} type="number" required min="1" max="1000000" step="1" value={item.quantity} disabled={busy} onChange={event => setItems(current => current.map(row => row.productId === item.productId ? { ...row, quantity: event.target.value } : row))} /></td><td><button type="button" disabled={busy} onClick={() => setItems(current => current.filter(row => row.productId !== item.productId))}>Xóa dòng</button></td></tr>)}</tbody></table>{!items.length && <p>Chọn sản phẩm và lượng cần cấp.</p>}</div>
    {error && <p className="auth-error" role="alert">{error}</p>}
    <div className="warehouse-actions"><button disabled={busy || !items.length}>{busy ? 'Đang lưu…' : initial ? 'Lưu thay đổi' : 'Tạo phiếu nhập hàng'}</button><button type="button" disabled={busy} onClick={onClose}>Đóng</button></div>
  </form>;
}

function ActionForm({ selected, initialAction, options, user, onClose, onSaved }) {
  const { kind } = selected;
  const row=readOnly?{...selected.row,canEdit:false,canManage:false,canReceive:false}:selected.row;
  const [action, setAction] = useState(initialAction);
  const [clientToken] = useState(newKey);
  const [employeeId, setEmployee] = useState('');
  const [reason, setReason] = useState('');
  const [evidence, setEvidence] = useState('');
  const [items, setItems] = useState((row.allocations ?? []).map(item => ({ ...item, damagedQuantity: 0 })));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const isReceipt = ['receive', 'incidents'].includes(action);
  const branchActor = isReceipt || (kind === 'request' && ['submit', 'cancel'].includes(action));
  const destination = options.warehouses.find(warehouse => warehouse.id === row.warehouseId);
  const employees = options.employees.filter(employee => !branchActor || employee.storeId === destination?.storeId);
  const needsReason = ['cancel', 'reject', 'incidents', 'resolve'].includes(action);
  function updateLot(lotId, field, value) {
    setItems(current => current.map(item => item.lotId === lotId ? { ...item, [field]: value } : item));
  }
  async function submit(event) {
    event.preventDefault(); setBusy(true); setError('');
    try {
      const path = action === 'create' ? '/transfers' : `/${kind === 'request' ? 'stock-requests' : 'transfers'}/${row.id}/${action}`;
      const result = await api(path, 'POST', {
        ...(action === 'create' ? { requestId: row.id } : {}), version: row.version, clientToken,
        employeeId: user.role === 'Admin' ? Number(employeeId) : null, reason, evidence,
        ...(isReceipt ? { items: items.map(item => ({ lotId: item.lotId, productId: item.productId, quantity: Number(item.quantity), damagedQuantity: Number(item.damagedQuantity) })) } : {}),
      });
      onSaved(result.data, action === 'create' ? 'transfer' : kind);
    } catch (failure) { setError(failure.message); } finally { setBusy(false); }
  }
  return <form className="customer-detail" onSubmit={submit}><h4>{actionLabels[action]}</h4>
    {action === 'approve' && <p>Duyệt cấp đủ lượng yêu cầu. Hệ thống phân bổ lô theo hạn dùng gần nhất và giữ chỗ tại kho tổng.</p>}
    {action === 'dispatch' && <p>Kiểm tra hàng và lô trước khi xác nhận giao. Hàng tiếp tục được giữ chỗ đến khi chi nhánh nhận đủ.</p>}
    {action === 'resolve' && <p>Ghi rõ cách xử lý và bằng chứng. Chi nhánh sẽ kiểm đếm lại trước khi xác nhận nhận đủ.</p>}
    <div className="account-form">
      {user.role === 'Admin' ? <label>Nhân viên thực hiện<select required disabled={busy} value={employeeId} onChange={event => setEmployee(event.target.value)}><option value="">Chọn nhân viên thực tế</option>{employees.map(employee => <option key={employee.id} value={employee.id}>{employee.name}</option>)}</select></label> : <p>Người thực hiện {user.name}</p>}
      {needsReason && <label>{action === 'resolve' ? 'Kết quả xử lý' : 'Lý do / mô tả sự cố'}<textarea required maxLength={1000} value={reason} disabled={busy} onChange={event => setReason(event.target.value)} /></label>}
      {['incidents', 'resolve'].includes(action) && <label>Tham chiếu bằng chứng / biên bản<textarea maxLength={1000} value={evidence} disabled={busy} onChange={event => setEvidence(event.target.value)} /></label>}
    </div>
    {isReceipt && <><p>Đối chiếu từng sản phẩm và mã lô trên hàng thực tế. Với sai hàng hoặc sai lô, ghi rõ trong sự cố và bằng chứng.</p><div className="account-table"><table><thead><tr><th>Sản phẩm / lô</th><th>Đơn vị</th><th>Đã gửi</th><th>Thực đếm</th><th>Trong đó hỏng</th><th>Hạn dùng</th></tr></thead><tbody>{items.map(item => <tr key={item.lotId}><td>{item.name}<br />{item.lotCode}</td><td>{item.unit}</td><td>{row.allocations.find(allocation => allocation.lotId === item.lotId).quantity}</td><td><input aria-label={`Thực nhận lô ${item.lotCode}`} required type="number" min="0" max="1000000" step="1" value={item.quantity} disabled={busy} onChange={event => updateLot(item.lotId, 'quantity', event.target.value)} /></td><td><input aria-label={`Số hỏng lô ${item.lotCode}`} required type="number" min="0" max={item.quantity} step="1" value={item.damagedQuantity} disabled={busy} onChange={event => updateLot(item.lotId, 'damagedQuantity', event.target.value)} /></td><td>{item.expiry}</td></tr>)}</tbody></table></div></>}
    {error && <p role="alert" className="auth-error">{error}</p>}
    <div className="warehouse-actions"><button disabled={busy}>{busy ? 'Đang xử lý…' : actionLabels[action]}</button>
      {action === 'receive' && <button type="button" disabled={busy} onClick={() => { setAction('incidents'); setError(''); }}>Ghi sự cố từ kết quả kiểm đếm này</button>}
      <button type="button" disabled={busy} onClick={onClose}>Đóng thao tác</button>
    </div>
  </form>;
}

function DocumentDetail({ selected, options, user, onClose, onEdit, onLinked, onSaved,readOnly=false }) {
  const { kind } = selected;
  const row=readOnly?{...selected.row,canEdit:false,canManage:false,canReceive:false}:selected.row;
  const [action, setAction] = useState(null);
  const actions = [];
  if (kind === 'request') {
    if (row.canEdit && row.status === 'Draft') actions.push('submit');
    if (row.canEdit && ['Draft', 'Submitted'].includes(row.status) && !row.transferId) actions.push('cancel');
    if (row.canManage && row.status === 'Submitted' && !row.transferId) actions.push('create', 'reject');
  } else {
    if (row.canManage && row.status === 'Draft') actions.push('approve');
    if (row.canManage && row.status === 'Approved') actions.push('dispatch');
    if (row.canManage && ['Draft', 'Approved'].includes(row.status)) actions.push('cancel');
    if (row.canReceive && row.status === 'Shipping') actions.push('receive', 'incidents');
    if (row.canManage && row.status === 'Incident') actions.push('resolve');
  }
  return <section className="customer-detail">
    <div className="panel-title-row"><h3>{row.code} · {labels[row.status]}</h3><button onClick={onClose}>Đóng chi tiết</button></div>
    <dl className="account-form"><div><dt>Chi nhánh / kho nhận</dt><dd>{row.warehouseName}</dd></div><div><dt>Nhân viên lập phiếu</dt><dd>{row.employeeName}</dd></div><div><dt>Ngày lập phiếu</dt><dd>{localTime(row.createdAt)}</dd></div><div><dt>Nguồn hàng</dt><dd>{kind === 'transfer' ? row.sourceName : 'Kho tổng'}</dd></div></dl>
    {kind === 'request' && <p>Phiếu đề nghị nhập hàng từ kho tổng. Tồn kho chỉ cập nhật sau khi chi nhánh xác nhận nhận hàng.</p>}
    {row.note && <p>{row.note}</p>}
    {kind === 'transfer' && <p><strong>Tổng giá trị hàng điều chuyển (theo giá nhập lô, không tính doanh thu):</strong> {row.totalValue != null ? formatMoney(row.totalValue) : '0 đ'}</p>}
    <div className="account-table"><table><thead><tr><th>Sản phẩm</th><th>Loại hàng</th><th>Đơn vị</th><th>Số lượng cần nhập</th></tr></thead><tbody>{row.items.map(item => <tr key={item.productId}><td>{item.sku} · {item.name}</td><td>{item.category || 'Chưa phân loại'}</td><td>{item.unit}</td><td>{item.quantity}</td></tr>)}</tbody></table></div>
    {kind === 'transfer' && <><h4>Lô phân bổ</h4><div className="account-table"><table><thead><tr><th>Sản phẩm</th><th>Mã lô quản lý</th><th>Lượng</th><th>Hạn dùng</th><th>Đơn giá nhập lô</th><th>Thành tiền</th><th>Chứng từ nguồn gốc</th></tr></thead><tbody>{row.allocations.map(item => <tr key={item.lotId}><td>{item.name}</td><td>{item.lotCode}</td><td>{item.quantity} {item.unit}</td><td>{item.expiry}</td><td>{item.unitCost != null ? formatMoney(item.unitCost) : '—'}</td><td>{item.lineTotal != null ? formatMoney(item.lineTotal) : '—'}</td><td>{item.sourceDocument}</td></tr>)}</tbody></table>{!row.allocations.length && <p>Lô được phân bổ khi duyệt giữ chỗ.</p>}</div></>}
    {row.incidents?.map(incident => <article className="notice" key={incident.id}><h4>{incident.resolved ? 'Sự cố đã xử lý' : 'Sự cố chờ xử lý'}</h4><p>{incident.reason}</p>{incident.evidence && <p>{incident.evidence}</p>}
      <ul>{incident.actual.map(item => <li key={item.lotId}>Lô #{item.lotId}, sản phẩm #{item.productId} · thực đếm {item.quantity} · hỏng {item.damagedQuantity}</li>)}</ul>
      {incident.resolved && <p>Kết quả xử lý {incident.resolution} {incident.resolutionEvidence}</p>}
    </article>)}
    <div className="warehouse-actions">
      {kind === 'request' && row.canEdit && row.status === 'Draft' && <button onClick={() => onEdit(row)}>Sửa nháp</button>}
      {kind === 'request' && row.transferId && <button onClick={() => onLinked(row.transferId)}>Mở {row.transferCode}</button>}
      {actions.map(name => <button key={name} onClick={() => setAction(name)}>{actionLabels[name]}</button>)}
    </div>
    {action && <ActionForm key={`${row.version}-${action}`} selected={selected} initialAction={action} options={options} user={user} onClose={() => setAction(null)} onSaved={(updated, updatedKind) => { setAction(null); onSaved(updated, updatedKind); }} />}
    <h4>Lịch sử thao tác</h4>
    <ol className="transfer-history">{row.history.map(event => <li key={event.id}><strong>{historyLabels[event.action] ?? event.action}</strong> · {event.employeeName || event.actorType} · {localTime(event.at)}{event.note && <p>{event.note}</p>}</li>)}</ol>
  </section>;
}

export default function Transfers({ mode, user,readOnly=false }) {
  const kind = mode === 'stock-requests' ? 'request' : 'transfer';
  const [options, setOptions] = useState({ warehouses: [], employees: [] });
  const [data, setData] = useState([]);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [warehouseId, setWarehouse] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [selected, setSelected] = useState(null);
  const [editor, setEditor] = useState(null);
  const refresh = () => setRevision(value => value + 1);
  useEffect(() => {
    const controller = new AbortController(); setLoading(true); setError('');
    const timer = setTimeout(async () => {
      try {
        const query = new URLSearchParams({ search, status, page, pageSize: 20 });
        if (warehouseId) query.set('warehouseId', warehouseId);
        if (from) query.set('from', from);
        if (to) query.set('to', to);
        const [result, lookups] = await Promise.all([
          api(`/${mode}?${query}`, 'GET', undefined, controller.signal), api('/stock-requests/options', 'GET', undefined, controller.signal),
        ]);
        if (!controller.signal.aborted) { setData(result.data); setTotal(result.total); setOptions(lookups); }
      } catch (failure) { if (failure.name !== 'AbortError') { setError(failure.message); setData([]); } }
      finally { if (!controller.signal.aborted) setLoading(false); }
    }, 200);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [mode, search, status, warehouseId, from, to, page, revision]);
  async function open(id, targetKind = kind) {
    setBusy(true); setError(''); setEditor(null);
    try { const result = await api(`/${targetKind === 'request' ? 'stock-requests' : 'transfers'}/${id}`); setSelected({ row: result.data, kind: targetKind }); }
    catch (failure) { setError(failure.message); } finally { setBusy(false); }
  }
  function saved(row, updatedKind = kind) { setEditor(null); setSelected({ row, kind: updatedKind }); setNotice('Đã lưu thao tác. Trạng thái và tồn kho được lấy lại từ hệ thống.'); refresh(); }
  if (selected && !editor) return <div className="accounts-panel warehouse-panel">
    {error && <p role="alert" className="auth-error">{error}</p>}
    {notice && <p role="status" className="auth-success">{notice}</p>}
    <DocumentDetail readOnly={readOnly} key={`${selected.kind}-${selected.row.id}-${selected.row.version}`} selected={selected} options={options} user={user} onClose={() => { setSelected(null); setNotice(''); }} onEdit={setEditor} onLinked={id => open(id, 'transfer')} onSaved={saved} />
  </div>;
  const statuses = kind === 'request' ? ['Draft', 'Submitted', 'Approved', 'Fulfilled', 'Rejected', 'Cancelled'] : ['Draft', 'Approved', 'Shipping', 'Incident', 'Received', 'Cancelled'];
  return <div className="accounts-panel warehouse-panel">
    <div className="warehouse-actions">{!readOnly && kind === 'request' && options.warehouses.some(row => row.type === 'Branch' && row.canRequest && (user.role === 'Admin' || row.storeId === user.storeId)) && <button disabled={loading || Boolean(error)} onClick={() => { setEditor({}); setSelected(null); }}>Tạo phiếu nhập hàng</button>}<button disabled={loading || busy} onClick={refresh}>Tải lại danh sách</button></div>
    {error && <p role="alert" className="auth-error">{error}</p>}{notice && <p role="status" className="auth-success">{notice}</p>}{loading && <p role="status">Đang tải chứng từ…</p>}
    <div className="account-form">
      <label>Tìm số phiếu / kho chi nhánh<input maxLength={160} value={search} onChange={event => { setSearch(event.target.value); setPage(1); }} /></label>
      <label>Trạng thái<select value={status} onChange={event => { setStatus(event.target.value); setPage(1); }}><option value="">Tất cả trạng thái</option>{statuses.map(value => <option key={value} value={value}>{labels[value]}</option>)}</select></label>
      <label>Kho chi nhánh<select disabled={user.role !== 'Admin' && !options.warehouses.some(row => row.canManage)} value={warehouseId} onChange={event => { setWarehouse(event.target.value); setPage(1); }}><option value="">{user.role === 'Admin' || options.warehouses.some(row => row.canManage) ? 'Tất cả trong phạm vi' : 'Chi nhánh được phân công'}</option>{options.warehouses.filter(row => row.type === 'Branch').map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
      <label>Từ ngày lập<input type="date" value={from} onChange={event => { setFrom(event.target.value); setPage(1); }} /></label>
      <label>Đến ngày lập<input type="date" value={to} onChange={event => { setTo(event.target.value); setPage(1); }} /></label>
    </div>
    {editor && <RequestForm key={editor.id ?? 'new'} initial={editor.id ? editor : null} options={options} user={user} onClose={() => setEditor(null)} onSaved={row => saved(row, 'request')} />}
    {!loading && !error && <><div className="account-table"><table><thead><tr><th>Số chứng từ</th><th>Chi nhánh nhận</th>{kind === 'transfer' && <><th>Yêu cầu nguồn</th><th>Tổng giá trị</th></>}<th>Người lập</th><th>Trạng thái</th><th>Thao tác</th></tr></thead><tbody>{data.map(row => <tr key={row.id}><td>{row.code}</td><td>{row.warehouseName}</td>{kind === 'transfer' && <><td>{row.requestCode}</td><td>{row.totalValue != null ? formatMoney(row.totalValue) : '—'}</td></>}<td>{row.employeeName}</td><td>{labels[row.status]}</td><td><button disabled={busy} onClick={() => open(row.id)}>Chi tiết</button></td></tr>)}</tbody></table>{!data.length && <p>Chưa có chứng từ phù hợp.</p>}</div>
      <div className="warehouse-actions"><button disabled={page === 1 || busy} onClick={() => setPage(value => value - 1)}>Trước</button><span>Trang {page} · {total} kết quả</span><button disabled={page * 20 >= total || busy} onClick={() => setPage(value => value + 1)}>Sau</button></div></>}
    {selected && !editor && <DocumentDetail readOnly={readOnly} key={`${selected.kind}-${selected.row.id}-${selected.row.version}`} selected={selected} options={options} user={user} onClose={() => setSelected(null)} onEdit={setEditor} onLinked={id => open(id, 'transfer')} onSaved={saved} />}
  </div>;
}
