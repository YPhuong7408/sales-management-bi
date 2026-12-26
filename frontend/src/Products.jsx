import React, { useEffect, useState } from 'react';
import ProductForm from './ProductForm.jsx';
import TransferPackEditor from './TransferPackEditor.jsx';
import { IconPlus, IconRefresh } from './components/Icons.jsx';
import { SkeletonTable, StatusBadge } from './components/UiPrimitives.jsx';
const initialFilters = { search: '', group: '', categoryId: '', brand: '', priceStatus: '', active: '' };
export default function Products({ categoriesOnly = false, isAdmin = false }) {
  const [rows, setRows] = useState([]), [categories, setCategories] = useState([]), [brands, setBrands] = useState([]);
  const [filters, setFilters] = useState(initialFilters), [page, setPage] = useState(1), [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true), [error, setError] = useState(''), [message, setMessage] = useState('');
  const [refresh, setRefresh] = useState(0), [editing, setEditing] = useState(null), [busy, setBusy] = useState(false);
  const [productEditor,setProductEditor]=useState(null),[detail,setDetail]=useState(null);
  const groups = [...new Set(categories.map(c => c.mainGroup))];
  const visibleCategories = categories.filter(c => !filters.group || c.mainGroup === filters.group);
  const setFilter = (key, value) => { setPage(1); setFilters(f => ({ ...f, [key]: value, ...(key === 'group' ? { categoryId: '' } : {}) })); };
  useEffect(() => {
    const controller = new AbortController();
    async function read(path) {
      const response = await fetch(path, { signal: controller.signal });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Không thể tải dữ liệu sản phẩm.');
      return result;
    }
    setLoading(true); setError('');
    const timer = setTimeout(async () => {
      try {
        const [groupsResult, products, options] = await Promise.all([
          read('/api/categories'),
          categoriesOnly ? Promise.resolve(null) : read(`/api/products?${new URLSearchParams({ page: String(page), ...Object.fromEntries(Object.entries(filters).filter(([,v]) => v !== '')) })}`),
          categoriesOnly ? Promise.resolve(null) : read('/api/products/filters'),
        ]);
        if (controller.signal.aborted) return;
        setCategories(groupsResult.data); setBrands(options?.brands ?? []);
        setRows(products?.data ?? []); setTotal(products?.pagination.total ?? 0);
      } catch (err) { if (!controller.signal.aborted) setError(err.message); }
      finally { if (!controller.signal.aborted) setLoading(false); }
    }, 200);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [filters, page, categoriesOnly, refresh]);
  async function mutate(path, method, body) {
    setBusy(true); setError(''); setMessage('');
    try {
      const response = await fetch('/api/categories' + path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}) });
      const result = response.status === 204 ? {} : await response.json();
      if (!response.ok) throw new Error(result.message || 'Không thể lưu loại sản phẩm.');
      setEditing(null); setMessage(method === 'DELETE' ? 'Đã xóa loại sản phẩm.' : 'Đã lưu loại sản phẩm.'); setRefresh(v => v + 1);
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  function save(event) {
    event.preventDefault(); const values = new FormData(event.currentTarget);
    mutate(editing.id ? `/${editing.id}` : '', editing.id ? 'PATCH' : 'POST', { name: values.get('name'), mainGroup: values.get('mainGroup') });
  }
  async function productApi(path='',method='GET',body) {
    const response=await fetch('/api/products'+path,{method,headers:{'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});
    const result=response.status===204?{}:await response.json();if(!response.ok)throw new Error(result.message||'Không thể xử lý sản phẩm.');return result;
  }
  async function openProduct(id,edit=false){setBusy(true);setError('');setDetail(null);setProductEditor(null);
    try{const row=(await productApi(`/${id}`)).data;if(edit)setProductEditor(row);else setDetail(row);}catch(err){setError(err.message);}finally{setBusy(false);}}
  async function saveProduct(body){setBusy(true);setError('');setMessage('');
    try{await productApi(productEditor.id?`/${productEditor.id}`:'',productEditor.id?'PATCH':'POST',body);setProductEditor(null);setDetail(null);setFilters(initialFilters);setPage(1);setRefresh(v=>v+1);setMessage('Đã lưu sản phẩm vào hệ thống.');}
    catch(err){setError(err.message);}finally{setBusy(false);}}
  async function changeProduct(id,action){setBusy(true);setError('');setMessage('');
    try{const row=(await productApi(`/${id}`)).data;
      if(!window.confirm(action==='delete'?`Xóa vĩnh viễn “${row.name}”? Chỉ xóa được sản phẩm chưa có dữ liệu liên quan.`:`${row.active?'Ngừng':'Khôi phục'} kinh doanh “${row.name}”?`))return;
      await productApi(`/${id}${action==='delete'?'':'/status'}`,action==='delete'?'DELETE':'PATCH',{version:row.version,...(action==='delete'?{}:{active:!row.active})});
      setDetail(null);setProductEditor(null);setPage(1);setRefresh(v=>v+1);setMessage(action==='delete'?'Đã xóa sản phẩm chưa được sử dụng.':'Đã cập nhật trạng thái kinh doanh.');
    }catch(err){setError(err.message);}finally{setBusy(false);}}
  const filteredCategories = visibleCategories.filter(c => c.name.toLocaleLowerCase('vi').includes(filters.search.toLocaleLowerCase('vi')));
  return <section className="accounts-panel">
    <div className="panel-title-row">
      <div className="warehouse-actions" style={{ margin: 0 }}>
        {!categoriesOnly && isAdmin && <button disabled={busy || loading} onClick={() => { setProductEditor({}); setDetail(null); setError(''); setMessage(''); }}><IconPlus size={15} /> Thêm sản phẩm</button>}
        {categoriesOnly && isAdmin && <button disabled={busy} onClick={() => { setEditing({ name: '', mainGroup: '' }); setError(''); }}><IconPlus size={15} /> Thêm loại sản phẩm</button>}
      </div>
      <div className="warehouse-actions" style={{ margin: 0 }}>
        <button type="button" className="btn-secondary" disabled={loading || busy} onClick={() => setRefresh(v => v + 1)}><IconRefresh size={14} /> Tải lại</button>
        <button type="button" className="btn-secondary" onClick={() => { setFilters(initialFilters); setPage(1); }}>Xóa bộ lọc</button>
      </div>
    </div>
    {!categoriesOnly && isAdmin && productEditor && <ProductForm product={productEditor} categories={categories} busy={busy} onSave={saveProduct} onClose={() => setProductEditor(null)} />}
    {!categoriesOnly && detail && <section className="customer-detail"><div className="panel-title-row"><h3>{detail.sku} · {detail.name}</h3><button type="button" className="btn-secondary btn-sm" onClick={() => setDetail(null)}>Đóng chi tiết</button></div><dl>
      {[['Nhóm', detail.category], ['Thương hiệu', detail.brand], ['Đơn vị', detail.unit], ['Dung tích', detail.capacity], ['Quy cách', detail.pack], ['Giá bán', detail.price === null ? 'Chưa có giá' : Number(detail.price).toLocaleString('vi-VN') + ' VNĐ'], ['Trạng thái', detail.active ? 'Đang kinh doanh' : 'Ngừng kinh doanh'], ['Mã tham chiếu', detail.sourceReference], ['Nguồn tham khảo', detail.sourceUrl], ['Mô tả', detail.note?.replace(/^.*?đơn vị mô phỏng,\s*/i, 'Đơn vị ')]].map(([label, value]) => <React.Fragment key={label}><dt>{label}</dt><dd>{value || 'Chưa có thông tin'}</dd></React.Fragment>)}
    </dl>{isAdmin && <TransferPackEditor productId={detail.id} unit={detail.unit} />}</section>}
    {categoriesOnly && isAdmin && editing && <form key={editing.id ?? 'new'} className="account-form" onSubmit={save}>
      <label>Nhóm chính<input name="mainGroup" list="category-groups" defaultValue={editing.mainGroup} maxLength={100} required disabled={busy} /></label>
      <datalist id="category-groups">{groups.map(g => <option key={g} value={g} />)}</datalist>
      <label>Tên loại sản phẩm<input name="name" defaultValue={editing.name} maxLength={100} required disabled={busy} /></label>
      <div className="warehouse-actions" style={{ margin: 0 }}><button disabled={busy} type="submit">{busy ? 'Đang lưu...' : 'Lưu loại sản phẩm'}</button><button className="btn-secondary" disabled={busy} type="button" onClick={() => setEditing(null)}>Hủy</button></div>
    </form>}
    <div className="filter-bar" style={{ marginBottom: 14 }}>
      <label>{categoriesOnly ? 'Tìm loại sản phẩm' : 'Tìm tên hoặc mã hàng'}<input placeholder="Nhập mã SKU hoặc tên..." value={filters.search} maxLength={200} onChange={e => setFilter('search', e.target.value)} /></label>
      <label>Nhóm chính<select value={filters.group} onChange={e => setFilter('group', e.target.value)}><option value="">Tất cả nhóm</option>{groups.map(g => <option key={g}>{g}</option>)}</select></label>
      {!categoriesOnly && <>
        <label>Loại sản phẩm<select value={filters.categoryId} onChange={e => setFilter('categoryId', e.target.value)}><option value="">Tất cả loại</option>{visibleCategories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        <label>Thương hiệu<select value={filters.brand} onChange={e => setFilter('brand', e.target.value)}><option value="">Tất cả thương hiệu</option>{brands.map(b => <option key={b}>{b}</option>)}</select></label>
        <label>Giá bán<select value={filters.priceStatus} onChange={e => setFilter('priceStatus', e.target.value)}><option value="">Tất cả</option><option value="missing">Chưa có giá</option><option value="priced">Đã có giá</option></select></label>
        <label>Trạng thái<select value={filters.active} onChange={e => setFilter('active', e.target.value)}><option value="">Tất cả</option><option value="1">Hoạt động</option><option value="0">Ngừng bán</option></select></label>
      </>}
    </div>
    {message && <p className="auth-success" role="status">{message}</p>}
    {error ? <p className="auth-error" role="alert">{error}</p> : loading ? <SkeletonTable rows={6} cols={6} /> : categoriesOnly ? <>
      <p className="dash-context" style={{ marginBottom: 8 }}>{groups.length} nhóm chính · {categories.length} loại sản phẩm. Chỉ xóa được loại chưa có sản phẩm.</p>
      <div className="account-table"><table><thead><tr><th>Nhóm chính</th><th>Loại sản phẩm</th><th className="num">Số sản phẩm</th>{isAdmin && <th>Thao tác</th>}</tr></thead><tbody>
        {filteredCategories.map(c => <tr key={c.id}><td>{c.mainGroup}</td><td><strong>{c.name}</strong></td><td className="num">{c.productCount}</td>{isAdmin && <td><button disabled={busy} onClick={() => setEditing(c)}>Sửa</button> <button className="btn-danger" disabled={busy || c.productCount > 0} title={c.productCount > 0 ? 'Loại đang có sản phẩm' : 'Xóa loại'} onClick={() => { if (window.confirm(`Xóa loại “${c.name}”?`)) mutate(`/${c.id}`, 'DELETE'); }}>Xóa</button></td>}</tr>)}
      </tbody></table>{!filteredCategories.length && <p className="dash-empty" style={{ padding: 16 }}>Không có loại sản phẩm khớp bộ lọc.</p>}</div>
    </> : <>
      <p className="dash-context" style={{ marginBottom: 8 }}><strong>{total}</strong> sản phẩm · Sản phẩm chưa đủ giá hoặc đơn vị tính sẽ chưa thể lập đơn bán.</p>
      <div className="account-table"><table><thead><tr><th>Mã hàng</th><th>Sản phẩm / Quy cách</th><th>Phân loại</th><th>Thương hiệu</th><th>ĐVT</th><th className="num">Giá bán (VNĐ)</th><th>Trạng thái</th><th>Thao tác</th></tr></thead><tbody>
        {rows.map(p => <tr key={p.id}><td><strong>{p.sku}</strong>{p.sourceReference && p.sourceReference !== p.sku && <div className="muted" style={{ fontSize: 11 }}>{p.sourceReference}</div>}</td><td><strong>{p.name}</strong><div className="muted" style={{ fontSize: 11.5 }}>{p.capacity || 'Chưa rõ dung tích'} · {p.pack || 'Chưa rõ quy cách'}</div></td><td>{p.mainGroup}<div className="muted" style={{ fontSize: 11.5 }}>{p.category}</div></td><td>{p.brand || '—'}</td><td>{p.unit || '—'}</td><td className="num"><strong>{p.price === null ? '—' : Number(p.price).toLocaleString('vi-VN', { maximumFractionDigits: 2 })}</strong></td><td><StatusBadge tone={!p.active ? 'neutral' : p.sellable ? 'success' : 'warning'}>{!p.active ? 'Ngừng bán' : p.sellable ? 'Sẵn sàng' : 'Chờ giá/ĐVT'}</StatusBadge></td><td><button disabled={busy} onClick={() => openProduct(p.id)}>Chi tiết</button>{isAdmin && <><button disabled={busy} onClick={() => openProduct(p.id, true)}>Sửa</button><button disabled={busy} onClick={() => changeProduct(p.id, 'status')}>{p.active ? 'Ngừng bán' : 'Mở bán'}</button><button className="btn-danger" disabled={busy} onClick={() => changeProduct(p.id, 'delete')}>Xóa</button></>}</td></tr>)}
      </tbody></table>{!rows.length && <p className="dash-empty" style={{ padding: 16 }}>Không có sản phẩm khớp bộ lọc.</p>}</div>
      <div className="warehouse-actions" style={{ justifyContent: 'space-between' }}><span className="muted" style={{ fontSize: 12.5 }}>Trang {page} / {Math.max(1, Math.ceil(total / 20))}</span><div style={{ display: 'flex', gap: 8 }}><button className="btn-secondary btn-sm" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>Trang trước</button><button className="btn-secondary btn-sm" disabled={page * 20 >= total} onClick={() => setPage(p => p + 1)}>Trang sau</button></div></div>
    </>}
  </section>;
}
