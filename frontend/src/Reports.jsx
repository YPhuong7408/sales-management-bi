import { AnalyticsView, range, analyticsPath } from './AnalyticsView.jsx';
import React, { useEffect, useState } from 'react';
import { formatMoney } from './money.js';
import ReportsDashboard from './ReportsDashboard.jsx';
import { IconDownload, IconRefresh } from './components/Icons.jsx';
import { InlineAlert, SkeletonTable, StatusBadge } from './components/UiPrimitives.jsx';

const titles = {
  overview: 'Dashboard BI',
  sales: 'Doanh thu',
  products: 'Sản phẩm',
  customers: 'Khách hàng',
  employees: 'Nhân viên',
  purchases: 'Nhập kho & Cấp hàng',
  inventory: 'Tồn kho hiện tại',
};
const centralTitles = {
  overview: 'Tổng quan kho tổng',
  purchases: 'Nhập kho & Cấp hàng',
  inventory: 'Tồn kho tổng hiện tại',
};
const labels = {
  Transfer: 'Nhận / cấp từ kho tổng',
  CentralIntake: 'Nhập kho tổng (Vinamilk)',
  New: 'Mua lần đầu trong kỳ',
  Returning: 'Quay lại trong kỳ',
  NoPurchase: 'Không mua theo bộ lọc trong kỳ',
  Never: 'Chưa có đơn hoàn tất',
  Anonymous: 'Khách lẻ',
};
const moneyKeys = new Set(['gross', 'discount', 'revenue', 'amount']);
const numberKeys = new Set([
  'orders',
  'quantity',
  'onHand',
  'reserved',
  'shipping',
  'available',
  'usable',
  'minimum',
  'maximum',
  'expiring',
  'expired',
  'daysSincePurchase',
]);
const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
const previousMonth = () => {
  const end = new Date(`${today()}T00:00:00Z`);
  end.setUTCDate(0);
  const to = end.toISOString().slice(0, 10);
  return { from: to.slice(0, 8) + '01', to };
};
const number = (v) => (v == null ? '—' : BigInt(String(v)).toLocaleString('vi-VN'));
const date = (v) => (v ? new Date(v).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }) : '—');
function cell(key, value) {
  if (value == null) return '—';
  if (moneyKeys.has(key)) return formatMoney(value);
  if (numberKeys.has(key)) return number(value);
  if (['at', 'firstPurchase', 'lastPurchase'].includes(key)) return date(value);
  if (['sourceType', 'segment'].includes(key)) return labels[value] ?? value;
  return String(value);
}

import PowerBi from './PowerBi.jsx';

export default function Reports({ user }) {
  const [embedded, setEmbedded] = useState(false);
  if (!['Admin', 'StoreManager', 'WarehouseManager'].includes(user.role)) return <LocalReports user={user} />;
  return <>
    <div className="segmented-tabs" role="group" aria-label="Nền tảng báo cáo">
      <button type="button" aria-pressed={!embedded} onClick={() => setEmbedded(false)}>Báo cáo hệ thống</button>
      <button type="button" aria-pressed={embedded} onClick={() => setEmbedded(true)}>Power BI</button>
    </div>
    {embedded ? <PowerBi key={user.role} role={user.role} /> : <LocalReports user={user} />}
  </>;
}

function LocalReports({ user }) {
  const [kind, setKind] = useState('overview');
  const [from, setFrom] = useState(() => range?.from ?? previousMonth().from);
  const [to, setTo] = useState(() => range?.to ?? previousMonth().to);
  const [storeId, setStore] = useState('');
  const [categoryId, setCategory] = useState('');
  const [group, setGroup] = useState(range ? 'month' : 'day');
  const [sort, setSort] = useState('revenue');
  const [alert, setAlert] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setSize] = useState(20);
  const [revision, setRevision] = useState(0);
  const [options, setOptions] = useState(null);
  const [optionError, setOptionError] = useState('');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const c = new AbortController();
    setOptions(null);
    setOptionError('');
    fetch(analyticsPath('/api/reports/options'), { signal: c.signal })
      .then(async (r) => {
        const b = await r.json();
        if (!r.ok) throw Error(b.message || 'Không tải được bộ lọc báo cáo.');
        if (!c.signal.aborted) setOptions(b);
      })
      .catch((e) => {
        if (e.name !== 'AbortError') setOptionError(e.message);
      });
    return () => c.abort();
  }, [user.id, user.role, user.storeId]);

  const query = new URLSearchParams({
    from,
    to,
    group,
    sort,
    alert,
    page,
    pageSize,
    ...(storeId ? { storeId } : {}),
    ...(categoryId ? { categoryId } : {}),
  }).toString();

  useEffect(() => {
    if (kind === 'overview') {
      setData(null);
      setError('');
      setLoading(false);
      return undefined;
    }
    const c = new AbortController();
    setLoading(true);
    setData(null);
    setError('');
    const timer = setTimeout(
      () =>
        fetch(analyticsPath('/api/reports/' + kind + '?' + query), { signal: c.signal })
          .then(async (r) => {
            const b = await r.json();
            if (!r.ok) throw Error(b.message || 'Không tải được báo cáo.');
            if (!c.signal.aborted) setData(b);
          })
          .catch((e) => {
            if (e.name !== 'AbortError') setError(e.message);
          })
          .finally(() => {
            if (!c.signal.aborted) setLoading(false);
          }),
      200
    );
    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, [kind, query, revision, user.id, user.role, user.storeId]);

  function change(set, value) {
    set(value);
    setPage(1);
  }
  function choose(value) {
    setKind(value);
    setSort('revenue');
    setAlert('');
    setPage(1);
  }
  function chooseHistory() {
    if (options?.source?.mode !== 'simulation') return;
    setFrom(options.source.from);
    setTo(options.source.to);
    setGroup('month');
    setPage(1);
  }

  const visibleTitles = user.role === 'WarehouseManager' ? centralTitles : titles;
  const columns = options?.columns[kind] ?? [];
  const expectedStore = user.role === 'Admin' ? (storeId ? Number(storeId) : null) : user.role === 'WarehouseManager' ? null : user.storeId;
  const current =
    data &&
    data.kind === kind &&
    data.filters.from === from &&
    data.filters.to === to &&
    data.filters.storeId === expectedStore &&
    data.filters.categoryId === (categoryId ? Number(categoryId) : null) &&
    data.filters.group === group &&
    data.filters.sort === sort &&
    data.filters.alert === alert &&
    data.pagination.page === page &&
    data.pagination.pageSize === pageSize;

  return (
    <section className="accounts-panel">
      <AnalyticsView/>
      <div className="panel-title-row">
        <div className="segmented-tabs" role="group" aria-label="Chọn báo cáo" style={{ marginBottom: 0 }}>
          {Object.entries(visibleTitles).map(([key, label]) => (
            <button type="button" key={key} aria-pressed={key === kind} onClick={() => choose(key)}>
              {label}
            </button>
          ))}
        </div>
        {options?.source?.mode === 'simulation' && (
          <span className="dash-sim-pill" role="note">
            Kỳ báo cáo · {options.source.from} – {options.source.to}
          </span>
        )}
      </div>

      <div className="filter-bar" style={{ marginTop: 12 }}>
        {kind !== 'inventory' && (
          <>
            <label>
              Từ ngày
              <input type="date" value={from} onChange={(e) => change(setFrom, e.target.value)} />
            </label>
            <label>
              Đến ngày
              <input type="date" value={to} onChange={(e) => change(setTo, e.target.value)} />
            </label>
          </>
        )}
        {user.role === 'Admin' ? (
          <label>
            Chi nhánh
            <select value={storeId} onChange={(e) => change(setStore, e.target.value)}>
              <option value="">Toàn hệ thống</option>
              {options?.stores.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                  {!s.active ? ' (ngừng hoạt động)' : ''}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <label>
            Phạm vi
            <input
              readOnly
              value={
                user.role === 'WarehouseManager'
                  ? 'Kho tổng'
                  : options?.stores.map((s) => s.name).join(', ') || 'Chi nhánh được phân công'
              }
            />
          </label>
        )}
        <label>
          Danh mục
          <select value={categoryId} onChange={(e) => change(setCategory, e.target.value)}>
            <option value="">Tất cả danh mục</option>
            {options?.categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        {kind === 'sales' && (
          <label>
            Nhóm theo
            <select value={group} onChange={(e) => change(setGroup, e.target.value)}>
              <option value="day">Ngày</option>
              <option value="month">Tháng</option>
              <option value="quarter">Quý</option>
              <option value="year">Năm</option>
            </select>
          </label>
        )}
        {kind === 'overview' && (
          <label>
            Diễn biến theo
            <select value={group} onChange={(e) => change(setGroup, e.target.value)}>
              <option value="day">Ngày</option>
              <option value="month">Tháng</option>
              <option value="quarter">Quý</option>
            </select>
          </label>
        )}
        {['products', 'customers'].includes(kind) && (
          <label>
            Sắp xếp
            <select value={sort} onChange={(e) => change(setSort, e.target.value)}>
              <option value="revenue">Giá trị bán giảm dần</option>
              {kind === 'products' ? (
                <>
                  <option value="quantity">Số lượng bán giảm dần</option>
                  <option value="slow">Bán ít / chưa bán trong kỳ</option>
                </>
              ) : (
                <option value="inactive">Lâu chưa mua / chưa từng mua</option>
              )}
            </select>
          </label>
        )}
        {kind === 'inventory' && (
          <label>
            Cảnh báo
            <select value={alert} onChange={(e) => change(setAlert, e.target.value)}>
              <option value="">Tất cả</option>
              <option value="low">Dưới ngưỡng thấp</option>
              <option value="high">Vượt ngưỡng cao</option>
              <option value="expiring">Sắp hết hạn (0–7 ngày)</option>
              <option value="expired">Đã hết hạn</option>
              <option value="unconfigured">Chưa cấu hình ngưỡng</option>
            </select>
          </label>
        )}
        {kind !== 'overview' && (
          <label style={{ maxWidth: 130 }}>
            Dòng / trang
            <select value={pageSize} onChange={(e) => change(setSize, Number(e.target.value))}>
              {[20, 50, 100].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
        )}
        <div className="filter-bar-actions">
          {options?.source?.mode === 'simulation' && (
            <button type="button" className="btn-secondary" onClick={chooseHistory}>
              Toàn kỳ
            </button>
          )}
          <button type="button" className="btn-secondary" disabled={loading} onClick={() => setRevision((v) => v + 1)}>
            <IconRefresh size={15} /> Tải lại
          </button>
        </div>
      </div>

      {kind === 'overview' && options && !optionError && (
        <ReportsDashboard user={user} filters={{ from, to, storeId, categoryId, group }} refreshKey={revision} />
      )}

      {(optionError || error) && (
        <div style={{ marginTop: 14 }}>
          <InlineAlert tone="error">{optionError || error}</InlineAlert>
        </div>
      )}

      {loading && (
        <div style={{ marginTop: 14 }}>
          <SkeletonTable rows={6} cols={5} />
        </div>
      )}

      {current && options && !loading && !error && !optionError && (
        <div style={{ marginTop: 16 }}>
          <div className="panel-title-row">
            <p className="dash-context">
              Cập nhật: {date(data.updatedAt)} ·{' '}
              {data.centralIncluded ? 'Toàn hệ thống' : 'Theo chi nhánh được chọn'} ·{' '}
              {kind === 'inventory' ? 'Số dư hiện tại' : `${from} đến ${to}`}
            </p>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              {data.reconciliation?.matches === true && <StatusBadge tone="success">Đối soát chi tiết khớp 100%</StatusBadge>}
              {data.reconciliation?.matches === false && <StatusBadge tone="danger">Chênh lệch đối soát</StatusBadge>}
              <a href={analyticsPath('/api/reports/' + kind + '.csv?' + query)} className="btn-secondary btn-sm">
                <IconDownload size={14} /> Xuất CSV
              </a>
            </div>
          </div>

          {!['inventory', 'purchases'].includes(kind) && (
            <div className="hr-summary">
              <p>Đơn phù hợp<strong>{number(data.summary.orders)}</strong></p>
              <p>Tiền hàng<strong>{formatMoney(data.summary.gross)}</strong></p>
              <p>Giảm giá<strong>{formatMoney(data.summary.discount)}</strong></p>
              <p>Giá trị bán<strong>{formatMoney(data.summary.revenue)}</strong></p>
            </div>
          )}

          {kind === 'purchases' && (
            <div className="hr-summary">
              {data.breakdown.map((b) => (
                <p key={b.sourceType}>
                  {labels[b.sourceType] ?? b.sourceType}
                  <strong>
                    {number(b.documents)} phiếu · {formatMoney(b.amount)}
                  </strong>
                </p>
              ))}
            </div>
          )}

          {kind === 'inventory' && (
            <div className="account-table" style={{ marginBottom: 14 }}>
              <table>
                <thead>
                  <tr>
                    <th>Đơn vị</th>
                    <th className="num">Ghi sổ</th>
                    <th className="num">Giữ</th>
                    <th className="num">Khả dụng</th>
                    <th className="num">Sắp hết hạn</th>
                    <th className="num">Đã hết hạn</th>
                  </tr>
                </thead>
                <tbody>
                  {data.breakdown.map((b, i) => (
                    <tr key={i}>
                      <td>{b.unit || 'Chưa xác định'}</td>
                      <td className="num">{number(b.onHand)}</td>
                      <td className="num">{number(b.reserved)}</td>
                      <td className="num"><strong>{number(b.available)}</strong></td>
                      <td className="num">{number(b.expiring)}</td>
                      <td className="num">{number(b.expired)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="account-table">
            <table>
              <thead>
                <tr>
                  {columns.map(([key, label]) => (
                    <th key={key} className={moneyKeys.has(key) || numberKeys.has(key) ? 'num' : undefined}>
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.data.map((r, i) => (
                  <tr
                    key={i}
                    className={
                      kind === 'inventory' && (BigInt(r.expired) > 0n || BigInt(r.expiring) > 0n)
                        ? 'expiry-alert-row'
                        : undefined
                    }
                  >
                    {columns.map(([key]) => (
                      <td key={key} className={moneyKeys.has(key) || numberKeys.has(key) ? 'num' : undefined}>
                        {cell(key, r[key])}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            {!data.data.length && <p className="dash-empty" style={{ padding: '16px' }}>Chưa có dữ liệu phù hợp bộ lọc.</p>}
          </div>

          <div className="warehouse-actions" style={{ justifyContent: 'space-between' }}>
            <span className="muted" style={{ fontSize: 12.5 }}>
              Trang {page} / {Math.max(1, Math.ceil(data.pagination.total / pageSize))} · {number(data.pagination.total)} dòng
            </span>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="btn-secondary btn-sm" disabled={page === 1} onClick={() => setPage((p) => p - 1)}>
                Trước
              </button>
              <button
                type="button"
                className="btn-secondary btn-sm"
                disabled={page * pageSize >= data.pagination.total}
                onClick={() => setPage((p) => p + 1)}
              >
                Sau
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
