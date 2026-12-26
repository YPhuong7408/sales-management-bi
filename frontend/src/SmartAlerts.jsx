import { formatSourceLabel } from './sourceLabel.mjs';
import {analyticsView} from './AnalyticsView.jsx';
import React, { useEffect, useState } from 'react';

async function api(path, options = {}) {
  const res = await fetch(`/api/alerts${path}`, {
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  const data = res.status === 204 ? {} : await res.json();
  if (!res.ok) throw new Error(data.message || 'Không thể tải cảnh báo tồn kho thông minh.');
  return data;
}

const MODE_OPTIONS = [
  { id: 'auto', label: 'Tự động thông minh (Đề xuất)', desc: 'Tự tính ngưỡng động theo tốc độ bán từng SKU (nhanh/chậm) + mùa lễ sắp tới + tín hiệu xu hướng.' },
  { id: 'fixed', label: 'Ngưỡng cố định tùy chỉnh', desc: 'Cảnh báo theo mức cố định do bạn nhập (ví dụ: 20) hoặc theo ngưỡng đã cấu hình cho từng sản phẩm.' },
  { id: 'seasonal', label: 'Theo mùa lễ / thời gian', desc: 'Dự báo nhu cầu theo mùa lễ Việt Nam (Giáng sinh, Tết, Mùa hè, Tựu trường, Trung Thu).' },
];

const LEVEL_LABELS = { red: 'Cần nhập ngay', yellow: 'Sắp chạm ngưỡng', green: 'An toàn' };

export default function SmartAlerts({ user, onClose, historical=false }) {
  const [mode, setMode] = useState(() => localStorage.getItem('salesbi_alert_mode') || 'auto');
  const [customThreshold, setCustomThreshold] = useState('20');
  const [useGlobalFixed, setUseGlobalFixed] = useState(false);
  const [eventCode, setEventCode] = useState('NOEL');
  const [leadTimeDays, setLeadTimeDays] = useState(2);
  const [safetyDays, setSafetyDays] = useState(3);
  const [source, setSource] = useState(historical?analyticsView:'auto');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [revision, setRevision] = useState(0);
  const [showTrendForm, setShowTrendForm] = useState(false);

  const canManageTrends = ['Admin', 'StoreManager', 'WarehouseManager'].includes(user.role);

  useEffect(() => {
    localStorage.setItem('salesbi_alert_mode', mode);
  }, [mode]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    const q = new URLSearchParams({
      mode,
      source,
      leadTimeDays: String(leadTimeDays),
      safetyDays: String(safetyDays),
      ...(mode === 'fixed' && useGlobalFixed && customThreshold !== '' ? { customThreshold } : {}),
      ...(mode === 'seasonal' && eventCode ? { eventCode } : {}),
    });
    api(`/inventory?${q}`, { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setData(result); })
      .catch(err => { if (err.name !== 'AbortError') setError(err.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [mode, useGlobalFixed, customThreshold, eventCode, leadTimeDays, safetyDays, source, revision]);

  async function addTrend(e) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setError(''); setNotice('');
    try {
      await api('/trends', {
        method: 'POST',
        body: JSON.stringify({
          title: f.get('title'),
          keywords: f.get('keywords'),
          multiplier: Number(f.get('multiplier')),
          durationDays: Number(f.get('durationDays')),
          note: f.get('note'),
        }),
      });
      e.currentTarget.reset();
      setShowTrendForm(false);
      setNotice('Đã thêm tín hiệu xu hướng mới. Hệ thống đã cập nhật ngưỡng động và thông báo đẩy.');
      setRevision(v => v + 1);
    } catch (err) { setError(err.message); }
  }

  async function toggleTrend(t) {
    try {
      await api(`/trends/${t.id}`, { method: 'PATCH', body: JSON.stringify({ active: !t.active }) });
      setRevision(v => v + 1);
    } catch (err) { setError(err.message); }
  }

  async function removeTrend(id) {
    try {
      await api(`/trends/${id}`, { method: 'DELETE' });
      setRevision(v => v + 1);
    } catch (err) { setError(err.message); }
  }

  return (
    <section className="customer-detail smart-alerts">
      <div className="panel-title-row">
        <h3>Trung tâm Cảnh báo Tồn kho Thông minh (3 chế độ)</h3>
        {onClose && <button type="button" className="btn-secondary btn-sm" onClick={onClose}>Quay lại bảng tồn kho</button>}
      </div>

      <div className="segmented-tabs" role="group" aria-label="Chọn chế độ cảnh báo tồn kho">
        {MODE_OPTIONS.map(opt => (
          <button
            key={opt.id}
            type="button"
            aria-pressed={mode === opt.id}
            onClick={() => setMode(opt.id)}
          >
            {opt.label}
          </button>
        ))}
      </div>
      <p className="muted">{MODE_OPTIONS.find(m => m.id === mode)?.desc}</p>

      <div className="account-form">
        {mode === 'fixed' && (
          <>
            <label>
              <input type="checkbox" checked={useGlobalFixed} onChange={e => setUseGlobalFixed(e.target.checked)} />
              {' '}Áp dụng chung 1 ngưỡng cố định cho tất cả SP
            </label>
            {useGlobalFixed && (
              <label>Ngưỡng cố định (ví dụ: 20)<input type="number" min="0" max="1000000" value={customThreshold} onChange={e => setCustomThreshold(e.target.value)} /></label>
            )}
          </>
        )}
        {mode === 'seasonal' && (
          <label>Chọn dịp lễ / mùa vụ
            <select value={eventCode} onChange={e => setEventCode(e.target.value)}>
              <option value="NOEL">Giáng sinh (Noel 24/12 · ×1.25)</option>
              <option value="NEW_YEAR">Tết Dương lịch (01/01 · ×1.20)</option>
              <option value="TET">Tết Nguyên Đán (Cao điểm · ×1.38)</option>
              <option value="CHILDREN_DAY">Quốc tế Thiếu nhi (01/06 · ×1.22)</option>
              <option value="SUMMER">Mùa hè cao điểm (Tháng 6–7 · ×1.25)</option>
              <option value="BACK_TO_SCHOOL">Mùa tựu trường (Tháng 9 · ×1.22)</option>
              <option value="MID_AUTUMN">Tết Trung Thu (×1.20)</option>
            </select>
          </label>
        )}
        {mode === 'auto' && (
          <>
            <label>Thời gian giao hàng (ngày)<input type="number" min="0" max="30" value={leadTimeDays} onChange={e => setLeadTimeDays(Number(e.target.value) || 0)} /></label>
            <label>Ngày dự phòng an toàn<input type="number" min="1" max="60" value={safetyDays} onChange={e => setSafetyDays(Number(e.target.value) || 1)} /></label>
          </>
        )}
        <label>Nguồn phân tích
          <select value={source} onChange={e => setSource(e.target.value)}>
            {analyticsView!=='live'&&<><option value="sales25">Kho và bán hàng 25 tháng</option><option value="history24">Kho và bán hàng 24 tháng</option></>}
            <option value="auto">Tự động (ưu tiên vận hành; dùng lịch sử 25 tháng nếu chưa có dữ liệu)</option>
            <option value="operational">Chỉ dữ liệu vận hành QuanLyBanHangBI</option>
            <option value="simulation">Tốc độ bán 25 tháng</option>
          </select>
        </label>
        <button type="button" disabled={loading} onClick={() => setRevision(v => v + 1)}>Tính lại cảnh báo</button>
      </div>

      {mode === 'auto' && data && (
        <div className="trend-box">
          <div className="panel-title-row">
            <h4>Tín hiệu xu hướng & sự kiện đang áp dụng</h4>
            {canManageTrends && (
              <button type="button" onClick={() => setShowTrendForm(v => !v)}>
                {showTrendForm ? 'Đóng form xu hướng' : '+ Thêm xu hướng viral / mùa vụ'}
              </button>
            )}
          </div>
          {showTrendForm && canManageTrends && (
            <form className="account-form" onSubmit={addTrend}>
              <label>Tên xu hướng<input name="title" placeholder="VD: Viral sữa chuối tháng này" required maxLength={150} /></label>
              <label>Từ khóa khớp sản phẩm (cách nhau dấu phẩy)<input name="keywords" placeholder="VD: chuối, socola, sữa chua" required /></label>
              <label>Hệ số tăng nhu cầu (1.0–5.0)<input name="multiplier" type="number" step="0.05" min="1" max="5" defaultValue="1.4" required /></label>
              <label>Dự kiến kéo dài (ngày)<input name="durationDays" type="number" min="1" max="180" defaultValue="30" required /></label>
              <label>Ghi chú<input name="note" placeholder="Lý do / nguồn xu hướng" maxLength={200} /></label>
              <button type="submit">Lưu xu hướng</button>
            </form>
          )}
          <ul>
            {data.trends?.map(t => (
              <li key={t.id}>
                <strong>{t.title}</strong> ({t.durationDays} ngày · ×{t.multiplier} · từ khóa: {t.keywords.join(', ')})
                {canManageTrends && (
                  <>
                    {' '}<button type="button" onClick={() => toggleTrend(t)}>{t.active ? 'Tạm tắt' : 'Kích hoạt'}</button>
                    {' '}<button type="button" onClick={() => removeTrend(t.id)}>Xóa</button>
                  </>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {notice && <p className="auth-success" role="status">{notice}</p>}
      {error && <p className="auth-error" role="alert">{error}</p>}
      {loading && <p role="status">Đang tính toán ngưỡng cảnh báo theo dữ liệu SQL…</p>}

      {data && !loading && (
        <>
          <p className="dash-context">
            <strong>Nguồn phân tích:</strong> {formatSourceLabel(data.sourceLabel)} · Đỏ: <strong>{data.summary.red}</strong> · Vàng: <strong>{data.summary.yellow}</strong> · Xanh: <strong>{data.summary.green}</strong> · Bán nhanh: <strong>{data.summary.fastMovers}</strong> · Bán chậm: <strong>{data.summary.slowMovers}</strong>
          </p>
          <div className="account-table">
            <table>
              <thead>
                <tr>
                  <th>Kho / Sản phẩm</th>
                  <th>Tốc độ bán / ngày</th>
                  <th>Phân loại</th>
                  <th>Tồn khả dụng</th>
                  <th>Ngưỡng cảnh báo ({mode === 'auto' ? 'Động' : mode === 'seasonal' ? 'Mùa lễ' : 'Cố định'})</th>
                  <th>Đề xuất nhập</th>
                  <th>Mức cảnh báo & Lý do</th>
                </tr>
              </thead>
              <tbody>
                {data.items.slice(0, 40).map(item => (
                  <tr key={`${item.warehouseId}-${item.productId}`}>
                    <td>{item.warehouseName}<br /><strong>{item.sku}</strong> · {item.name}</td>
                    <td>{item.avgDailySales} {item.unit || 'ĐV'}{item.growthPct !== 0 && <><br /><small>{item.growthPct > 0 ? `+${item.growthPct}%` : `${item.growthPct}%`} (7 ngày)</small></>}</td>
                    <td>{item.velocityClass}</td>
                    <td>{item.usable}{item.daysOfCover !== null && <><br /><small>~{item.daysOfCover} ngày</small></>}</td>
                    <td><strong>{item.effectiveThreshold}</strong></td>
                    <td>{item.suggestedOrderQty > 0 ? <strong>+{item.suggestedOrderQty}</strong> : '—'}</td>
                    <td>
                      <span className={`dash-level ${item.alertLevel}`}>{LEVEL_LABELS[item.alertLevel]}</span>
                      <br /><small>{item.reason}</small>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {data.items.length > 40 && <p className="muted">Hiển thị top 40 mặt hàng ưu tiên nhất trên tổng {data.items.length} dòng trong phạm vi.</p>}
        </>
      )}
    </section>
  );
}
