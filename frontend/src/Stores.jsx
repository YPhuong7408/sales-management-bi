import React, { useEffect, useState } from 'react';

async function api(path = '', options = {}) {
  const response = await fetch(`/api/stores${path}`, {
    credentials: 'same-origin',
    ...options,
    headers: { 'Content-Type': 'application/json' },
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || 'Không thể tải hoặc lưu dữ liệu cửa hàng.');
  return data;
}

export default function Stores({ user }) {
  const [rows, setRows] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [showForm, setShowForm] = useState(false);

  async function load() {
    setLoading(true);
    setError('');
    try {
      const result = await api();
      setRows(result.data ?? []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  async function createStore(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const result = await api('', {
        method: 'POST',
        body: JSON.stringify({ name: values.get('name'), address: values.get('address') }),
      });
      form.reset();
      setShowForm(false);
      setMessage(result.message || 'Đã tạo chi nhánh.');
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const filtered = rows.filter(row =>
    `${row.code ?? ''} ${row.name ?? ''} ${row.address ?? ''}`.toLocaleLowerCase('vi').includes(search.toLocaleLowerCase('vi'))
  );

  return (
    <section className="accounts-panel">
      <p>Danh sách các chi nhánh bán lẻ đang hoạt động trong chuỗi. Khi tạo chi nhánh mới, hệ thống tự động khởi tạo kho chi nhánh tương ứng.</p>
      <div className="warehouse-actions">
        {user.role === 'Admin' && (
          <button type="button" disabled={busy} onClick={() => setShowForm(v => !v)}>
            {showForm ? 'Đóng form thêm chi nhánh' : '+ Thêm chi nhánh'}
          </button>
        )}
        <button type="button" disabled={loading || busy} onClick={load}>Tải lại</button>
      </div>
      {error && <p className="auth-error" role="alert">{error}</p>}
      {message && <p className="auth-success" role="status">{message}</p>}
      {showForm && user.role === 'Admin' && (
        <form className="account-form" onSubmit={createStore}>
          <label>Tên chi nhánh<input name="name" maxLength={150} required disabled={busy} /></label>
          <label>Địa chỉ<input name="address" maxLength={255} disabled={busy} /></label>
          <button type="submit" disabled={busy}>{busy ? 'Đang lưu...' : 'Lưu chi nhánh'}</button>
        </form>
      )}
      <label>Tìm mã, tên hoặc địa chỉ<input value={search} maxLength={160} onChange={e => setSearch(e.target.value)} /></label>
      {loading ? <p role="status">Đang tải danh sách cửa hàng...</p> : (
        <div className="account-table">
          <table>
            <thead>
              <tr><th>Mã chi nhánh</th><th>Tên cửa hàng</th><th>Địa chỉ</th><th>Nhân sự hoạt động</th><th>Trạng thái</th></tr>
            </thead>
            <tbody>
              {filtered.map(row => (
                <tr key={row.id}>
                  <td>{row.code || `CN_${row.id}`}</td>
                  <td>{row.name}</td>
                  <td>{row.address || 'Chưa cập nhật'}</td>
                  <td>{row.employeeCount ?? 0}</td>
                  <td>{row.active === false ? 'Ngừng hoạt động' : 'Đang hoạt động'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!error && !filtered.length && <p>{rows.length ? 'Không có chi nhánh khớp tìm kiếm.' : 'Chưa có chi nhánh.'}</p>}
        </div>
      )}
    </section>
  );
}
