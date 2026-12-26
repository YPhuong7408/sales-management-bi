import { canViewPage } from './navigation.mjs';
import { AnalyticsView, range, analyticsPath } from './AnalyticsView.jsx';
import React, { useEffect, useMemo, useState } from 'react';
import PushAlertBanner from './PushAlertBanner.jsx';
import {
  HorizontalRankChart,
  OrderStatusDonutChart,
  RevenueTrendChart,
  Sparkline,
} from './components/Charts.jsx';
import {
  IconAlertTriangle,
  IconArrowRight,
  IconBox,
  IconCart,
  IconCheckCircle,
  IconClock,
  IconLayers,
  IconPlus,
  IconReceipt,
  IconRefresh,
  IconTrendingUp,
  IconTruck,
  IconUsers,
  IconWallet,
} from './components/Icons.jsx';
import {
  EmptyStateCard,
  InlineAlert,
  SkeletonKpiGrid,
  SkeletonTable,
  StatusBadge,
} from './components/UiPrimitives.jsx';

const money = (value) =>
  Number(value || 0).toLocaleString('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 });
const number = (value) => Number(value || 0).toLocaleString('vi-VN');
const date = (value) => (value ? new Date(value).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }) : '—');
const today = () => new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);

const STATUS_LABELS = {
  Draft: 'Nháp',
  Processing: 'Đang xử lý',
  Completed: 'Hoàn thành',
  Cancelled: 'Đã hủy',
  Confirmed: 'Đã xác nhận',
  Returned: 'Đã trả hàng',
  Received: 'Đã nhận',
  Approved: 'Đã duyệt',
  Shipping: 'Đang giao',
  Incident: 'Có sự cố',
};

const STATUS_TONE = {
  Completed: 'success',
  Confirmed: 'success',
  Received: 'success',
  Processing: 'info',
  Approved: 'info',
  Shipping: 'info',
  Draft: 'neutral',
  Cancelled: 'danger',
  Incident: 'danger',
};

const LEVEL_LABELS = {
  red: 'Cần bổ sung',
  yellow: 'Gần ngưỡng',
  green: 'Đủ hàng',
  unconfigured: 'Chưa cấu hình',
};

function DataTable({ headers, rows, alignRight = [], empty = 'Chưa có dữ liệu trong khoảng thời gian đã chọn.' }) {
  if (!rows.length) {
    return <EmptyStateCard compact title="Chưa có dữ liệu" description={empty} />;
  }
  return (
    <div className="account-table">
      <table>
        <thead>
          <tr>
            {headers.map((h, idx) => (
              <th key={h} className={alignRight.includes(idx) ? 'num' : undefined}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i}>
              {row.map((cell, j) => (
                <td key={j} className={alignRight.includes(j) ? 'num' : undefined}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function Dashboard({ user, onOpenAssistant }) {
  const canViewReports = canViewPage(user, 'reports');
  const [period, setPeriod] = useState(range ? 'history' : user.role === 'Staff' ? 'today' : 'month');
  const [from, setFrom] = useState(range ? range.from : user.role === 'Staff' ? today() : today().slice(0, 8) + '01');
  const [to, setTo] = useState(range?.to ?? today());
  const [store, setStore] = useState('');
  const [group, setGroup] = useState(range ? 'month' : 'day');
  const [revision, setRevision] = useState(0);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [stores, setStores] = useState([]);

  useEffect(() => {
    const controller = new AbortController();
    setData(null);
    setLoading(true);
    setError('');
    const q = new URLSearchParams({ from, to, group, ...(store ? { storeId: store } : {}) });
    fetch(analyticsPath(`/api/dashboard?${q}`), { signal: controller.signal })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.message || 'Không thể tải Tổng quan.');
        return result;
      })
      .then((result) => {
        if (!controller.signal.aborted) {
          setData(result);
          setStores(result.scope.stores);
        }
      })
      .catch((failure) => {
        if (!controller.signal.aborted) setError(failure.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [from, to, store, group, revision, user.id, user.role]);

  function choose(value) {
    setPeriod(value);
    if (value === 'custom') return;
    if (value === 'history') {
      setFrom(data?.source?.from ?? '2024-12-01');
      setTo(data?.source?.to ?? '2026-12-21');
      setGroup('month');
      return;
    }
    const end = today();
    const start = new Date(end + 'T00:00:00Z');
    if (value === '7') start.setUTCDate(start.getUTCDate() - 6);
    if (value === '30') start.setUTCDate(start.getUTCDate() - 29);
    setFrom(value === 'month' ? end.slice(0, 8) + '01' : start.toISOString().slice(0, 10));
    setTo(end);
  }

  const isCentral = ['WarehouseManager', 'WarehouseStaff'].includes(user.role);
  const manager = !['Staff', 'WarehouseStaff'].includes(user.role);
  const s = data?.summary;
  const current =
    data &&
    data.filters.from === from &&
    data.filters.to === to &&
    data.filters.group === group &&
    (user.role !== 'Admin' || data.filters.storeId === (store ? Number(store) : null));

  // Derived real metrics from actual SQL response (no synthetic figures)
  const derived = useMemo(() => {
    if (!data || !s) return null;
    const redCount = data.alerts.filter((r) => r.level === 'red').reduce((n, r) => n + r.count, 0);
    const lowProducts = data.alerts[0]?.lowProducts ?? redCount;
    const yellowCount = data.alerts.filter((r) => r.level === 'yellow').reduce((n, r) => n + r.count, 0);
    const unconfiguredCount = data.alerts.filter((r) => r.level === 'unconfigured').reduce((n, r) => n + r.count, 0);
    const completed = Number(s.completedInPeriod || 0);
    const orderCount = Number(s.orderCount || 0);
    const revenueNum = Number(s.revenue || 0);
    const aov = completed > 0 ? revenueNum / completed : 0;
    const statusMap = Object.fromEntries((data.statuses || []).map((st) => [st.status, Number(st.count || 0)]));
    const pendingOrders = (statusMap.Draft || 0) + (statusMap.Processing || 0);
    const cancelledOrders = statusMap.Cancelled || 0;
    const cancelRate = orderCount > 0 ? (cancelledOrders / orderCount) * 100 : 0;

    // Build prioritized Action Center items from real operational data
    const actionItems = [];
    if (redCount > 0) {
      actionItems.push({
        id: 'stock-red',
        tone: 'danger',
        severityLabel: 'Khẩn cấp',
        title: `${number(lowProducts)} mặt hàng chạm hoặc dưới ngưỡng tại ${number(redCount)} cặp kho – SKU`,
        description: isCentral
          ? 'Tồn khả dụng tại Kho tổng đã chạm hoặc thấp hơn ngưỡng tối thiểu. Cần lập phiếu nhập nguồn sớm.'
          : 'Tồn khả dụng thấp hơn ngưỡng an toàn. Nên lập yêu cầu cấp hàng từ Kho tổng để tránh hết hàng.',
        cta: isCentral ? 'Nhập vào kho tổng' : 'Xem danh sách cần bổ sung',
        href: isCentral ? '#/purchases?view=central' : '#/inventory?alert=low'+(store?'&store='+store:''),
      });
    }
    if (isCentral && Number(s.activeRequests || 0) > 0) {
      actionItems.push({
        id: 'central-active',
        tone: 'warning',
        severityLabel: 'Cần xử lý',
        title: `${number(s.activeRequests)} yêu cầu cấp hàng đang chờ Kho tổng`,
        description: 'Có phiếu yêu cầu từ chi nhánh đang chờ kiểm kho, chuẩn bị hàng, duyệt xuất hoặc đối soát.',
        cta: 'Xử lý giao hàng ngay',
        href: '#/purchases?view=receipts',
      });
    }
    if (!isCentral && pendingOrders > 0) {
      actionItems.push({
        id: 'orders-pending',
        tone: 'warning',
        severityLabel: 'Chờ xử lý',
        title: `${number(pendingOrders)} đơn hàng đang ở trạng thái Nháp / Đang xử lý`,
        description: `Gồm ${number(statusMap.Draft || 0)} đơn nháp và ${number(statusMap.Processing || 0)} đơn đang xử lý trong kỳ ${from} – ${to}.`,
        cta: 'Mở danh sách đơn bán',
        href: '#/sales',
      });
    }
    if (!isCentral && cancelRate >= 5 && cancelledOrders > 0) {
      actionItems.push({
        id: 'cancel-rate',
        tone: 'danger',
        severityLabel: 'Bất thường',
        title: `Tỷ lệ hủy đơn ở mức ${cancelRate.toFixed(1)}% (${number(cancelledOrders)} đơn)`,
        description: 'Tỷ lệ hủy cao hơn mức 5% trong kỳ đã chọn. Nên rà soát nguyên nhân thiếu tồn hoặc thao tác tạo đơn.',
        cta: 'Kiểm tra đơn bán',
        href: '#/sales',
      });
    }
    if (yellowCount > 0) {
      actionItems.push({
        id: 'stock-yellow',
        tone: 'warning',
        severityLabel: 'Theo dõi',
        title: `${number(yellowCount)} mặt hàng gần chạm ngưỡng cảnh báo`,
        description: 'Tồn khả dụng đang nằm trong vùng 100% – 120% ngưỡng tối thiểu, cần theo dõi tốc độ bán.',
        cta: 'Mở cảnh báo 3 chế độ',
        href: '#/inventory?smart=1',
      });
    }
    if (unconfiguredCount > 0 && actionItems.length < 3) {
      actionItems.push({
        id: 'stock-unconfigured',
        tone: 'info',
        severityLabel: 'Gợi ý cấu hình',
        title: `${number(unconfiguredCount)} dòng kho – sản phẩm chưa cấu hình ngưỡng`,
        description: 'Thiết lập ngưỡng tối thiểu hoặc bật chế độ cảnh báo tự động theo tốc độ bán.',
        cta: 'Cấu hình tồn kho',
        href: '#/inventory',
      });
    }

    return {
      redCount,
      lowProducts,
      yellowCount,
      aov,
      pendingOrders,
      cancelledOrders,
      cancelRate,
      actionItems,
    };
  }, [data, s, isCentral, from, to, store]);

  const scopeLabel = isCentral
    ? 'Kho tổng công ty'
    : store
      ? stores.find((r) => r.id === Number(store))?.name
      : data?.scope.centralIncluded
        ? 'Toàn hệ thống (gồm Kho tổng)'
        : data?.scope.stores.map((r) => r.name).join(', ');

  return (
    <section className="dashboard">
      <AnalyticsView/>
      <div className="filter-bar" role="region" aria-label="Bộ lọc thời gian và phạm vi">
        <label>
          Kỳ dữ liệu
          <select value={period} onChange={(e) => choose(e.target.value)}>
            <option value="today">Hôm nay</option>
            <option value="7">7 ngày gần nhất</option>
            <option value="30">30 ngày gần nhất</option>
            <option value="month">Tháng hiện tại</option>
            {(range || data?.source?.mode === 'simulation') && <option value="history">Toàn kỳ</option>}
            <option value="custom">Tùy chỉnh</option>
          </select>
        </label>
        <label>
          Từ ngày
          <input
            type="date"
            value={from}
            onChange={(e) => {
              setPeriod('custom');
              setFrom(e.target.value);
            }}
          />
        </label>
        <label>
          Đến ngày
          <input
            type="date"
            value={to}
            onChange={(e) => {
              setPeriod('custom');
              setTo(e.target.value);
            }}
          />
        </label>
        {(user.role === 'Admin' || (!isCentral && manager)) && (
          <label>
            Chi nhánh
            <select value={store} onChange={(e) => setStore(e.target.value)}>
              <option value="">
                {user.role === 'Admin' ? 'Toàn hệ thống (gồm Kho tổng)' : 'Tất cả chi nhánh được quản lý'}
              </option>
              {stores.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          Nhóm biểu đồ
          <select value={group} onChange={(e) => setGroup(e.target.value)}>
            <option value="day">Theo ngày</option>
            <option value="month">Theo tháng</option>
          </select>
        </label>
        <div className="filter-bar-actions">
          <button type="button" className="btn-secondary" disabled={loading} onClick={() => setRevision((v) => v + 1)}>
            <IconRefresh size={15} />
            <span>Tải lại</span>
          </button>
        </div>
      </div>

      {/* Quick Actions & Data Source Context */}
      <div className="dash-top-strip">
        <nav className="dash-shortcuts" aria-label="Thao tác nhanh">
          {isCentral ? (
            <>
              <a href="#/purchases?view=central" className="shortcut-primary">
                <IconPlus size={15} /> Nhập kho tổng
              </a>
              <a href="#/purchases?view=receipts">
                <IconTruck size={15} /> Xử lý cấp hàng
              </a>
              <a href="#/inventory">
                <IconLayers size={15} /> Tồn kho tổng
              </a>
              <a href="#/products">
                <IconBox size={15} /> Sản phẩm
              </a>
            </>
          ) : (
            <>
              <a href="#/sales" className="shortcut-primary">
                <IconPlus size={15} /> Tạo đơn bán
              </a>
              <a href="#/purchases">
                <IconTruck size={15} /> Yêu cầu nhập hàng
              </a>
              <a href="#/inventory">
                <IconLayers size={15} /> Tồn kho
              </a>
              <a href="#/products">
                <IconBox size={15} /> Sản phẩm
              </a>
              <a href="#/customers">
                <IconUsers size={15} /> Khách hàng
              </a>
            </>
          )}
        </nav>

        {current && !loading && (
          <div className="dash-context-bar">
            {data.source?.mode === 'simulation' && (
              <span className="dash-sim-pill" role="note">
                Kỳ báo cáo · {data.source.from} – {data.source.to}
              </span>
            )}
            <span>
              Phạm vi: <strong>{scopeLabel}</strong> · Cập nhật {date(data.updatedAt)}
            </span>
          </div>
        )}
      </div>

      {/* Loading & Error States */}
      {loading && (
        <>
          <SkeletonKpiGrid count={isCentral ? 4 : 6} />
          <SkeletonTable rows={4} cols={5} />
        </>
      )}

      {error && (
        <InlineAlert
          tone="error"
          title="Không thể tổng hợp dữ liệu Tổng quan"
          action={
            <button type="button" className="btn-secondary btn-sm" onClick={() => setRevision((v) => v + 1)}>
              Thử lại
            </button>
          }
        >
          {error}
        </InlineAlert>
      )}

      {current && !loading && derived && (
        <>
          {/* TIER 1: EXECUTIVE KPI METRICS */}
          <section aria-label="Chỉ số kinh doanh chính">
            <div className="kpi-grid">
              {isCentral ? (
                <>
                  <article className="kpi-card kpi-featured">
                    <div className="kpi-head">
                      <p className="kpi-label">Nhập kho tổng đã xác nhận</p>
                      <span className="kpi-icon-wrap"><IconTruck size={16} /></span>
                    </div>
                    <strong className="kpi-value">{money(s.centralIntakes?.total ?? 0)}</strong>
                    <span className="kpi-sub">{number(s.centralIntakes?.count ?? 0)} phiếu nhập nguồn · kỳ {from} – {to}</span>
                  </article>

                  <article className="kpi-card">
                    <div className="kpi-head">
                      <p className="kpi-label">Đã cấp cho chi nhánh</p>
                      <span className="kpi-icon-wrap"><IconLayers size={16} /></span>
                    </div>
                    <strong className="kpi-value">{money(s.branchReceipts?.total ?? 0)}</strong>
                    <span className="kpi-sub">{number(s.branchReceipts?.count ?? 0)} phiếu hoàn tất · tính theo giá vốn lô</span>
                  </article>

                  <article className={`kpi-card ${Number(s.activeRequests || 0) > 0 ? 'kpi-warning' : ''}`}>
                    <div className="kpi-head">
                      <p className="kpi-label">Yêu cầu cấp hàng đang xử lý</p>
                      <span className="kpi-icon-wrap"><IconClock size={16} /></span>
                    </div>
                    <strong className="kpi-value">{s.activeRequests==null?'—':number(s.activeRequests)}</strong>
                    <span className="kpi-sub">{s.activeRequests==null?'Chỉ có dữ liệu phiếu đã nhận':'Chờ kiểm kho, chuẩn bị, duyệt xuất hoặc đối soát'}</span>
                  </article>

                  <article className={`kpi-card ${derived.redCount > 0 ? 'kpi-danger' : 'kpi-success'}`}>
                    <div className="kpi-head">
                      <p className="kpi-label">Mặt hàng dưới ngưỡng</p>
                      <span className="kpi-icon-wrap"><IconAlertTriangle size={16} /></span>
                    </div>
                    <a className="kpi-value" href={'#/inventory?alert=low'+(store?'&store='+store:'')}>{data.alerts.length&&data.alerts.every(a=>a.level==='unconfigured')?'Chưa đặt ngưỡng':number(derived.lowProducts)}</a>
                    <span className="kpi-sub">{number(s.products)} SKU hoạt động · {number(s.categories)} nhóm</span>
                  </article>
                </>
              ) : (
                <>
                  <article className="kpi-card kpi-featured">
                    <div className="kpi-head">
                      <p className="kpi-label">Doanh thu đơn hoàn tất</p>
                      <span className="kpi-icon-wrap"><IconWallet size={16} /></span>
                    </div>
                    <div className="kpi-value-row">
                      <strong className="kpi-value">{money(s.revenue)}</strong>
                      <Sparkline values={(data.trend || []).map((r) => r.revenue)} />
                    </div>
                    <span className="kpi-sub">{number(s.completedInPeriod)} đơn hoàn tất · kỳ {from} – {to}</span>
                  </article>

                  <article className="kpi-card">
                    <div className="kpi-head">
                      <p className="kpi-label">Giá trị đơn trung bình (AOV)</p>
                      <span className="kpi-icon-wrap"><IconTrendingUp size={16} /></span>
                    </div>
                    <strong className="kpi-value">{money(derived.aov)}</strong>
                    <span className="kpi-sub">Doanh thu chia số đơn hoàn thành trong kỳ</span>
                  </article>

                  <article className={`kpi-card ${derived.cancelRate >= 5 ? 'kpi-danger' : ''}`}>
                    <div className="kpi-head">
                      <p className="kpi-label">Tổng đơn &amp; Tỷ lệ hủy</p>
                      <span className="kpi-icon-wrap"><IconReceipt size={16} /></span>
                    </div>
                    <strong className="kpi-value">{number(s.orderCount)}</strong>
                    <span className="kpi-sub">
                      Hủy: {number(derived.cancelledOrders)} ({derived.cancelRate.toFixed(1)}%) · Chờ: {number(derived.pendingOrders)}
                    </span>
                  </article>

                  <article className="kpi-card">
                    <div className="kpi-head">
                      <p className="kpi-label">Chi nhánh đã nhận hàng</p>
                      <span className="kpi-icon-wrap"><IconTruck size={16} /></span>
                    </div>
                    <strong className="kpi-value">{money(s.branchReceipts.total)}</strong>
                    <span className="kpi-sub">{number(s.branchReceipts.count)} phiếu chuyển đã nhận · giá vốn</span>
                  </article>

                  <article className={`kpi-card ${derived.redCount > 0 ? 'kpi-danger' : 'kpi-success'}`}>
                    <div className="kpi-head">
                      <p className="kpi-label">Mặt hàng cần bổ sung</p>
                      <span className="kpi-icon-wrap"><IconAlertTriangle size={16} /></span>
                    </div>
                    <a className="kpi-value" href={'#/inventory?alert=low'+(store?'&store='+store:'')}>{data.alerts.length&&data.alerts.every(a=>a.level==='unconfigured')?'Chưa đặt ngưỡng':number(derived.lowProducts)}</a>
                    <span className="kpi-sub">
                      {number(derived.redCount)} cặp kho – SKU chạm hoặc dưới ngưỡng · {number(derived.yellowCount)} cặp gần ngưỡng
                    </span>
                  </article>

                  <article className="kpi-card">
                    <div className="kpi-head">
                      <p className="kpi-label">
                        {data.scope.centralIncluded ? 'Khách hàng & Danh mục' : 'Khách có đơn tại chi nhánh'}
                      </p>
                      <span className="kpi-icon-wrap"><IconUsers size={16} /></span>
                    </div>
                    <strong className="kpi-value">{number(s.customers)}</strong>
                    <span className="kpi-sub">
                      {number(s.products)} SKU hoạt động
                      {user.role === 'Admin' ? ` · ${number(s.employees)} NV / ${number(s.branches)} CN` : ''}
                    </span>
                  </article>
                </>
              )}
            </div>
          </section>

          {/* TIER 2: ACTION CENTER ("CẦN CHÚ Ý") + PROACTIVE PUSH ALERTS */}
          <PushAlertBanner user={user} onOpenAssistant={onOpenAssistant} />

          <section className="action-center" aria-label="Khu vực cần chú ý">
            <div className="action-center-header">
              <div className="action-center-title">
                <IconAlertTriangle size={18} />
                <h2>Cần chú ý ngay</h2>
                <StatusBadge tone={derived.actionItems.some((a) => a.tone === 'danger') ? 'danger' : derived.actionItems.length ? 'warning' : 'success'}>
                  {derived.actionItems.length ? `${derived.actionItems.length} vấn đề` : 'Ổn định'}
                </StatusBadge>
              </div>
              <a href="#/inventory?smart=1" className="action-item-cta">
                Mở trung tâm cảnh báo <IconArrowRight size={13} />
              </a>
            </div>

            {derived.actionItems.length > 0 ? (
              <div className="action-center-list">
                {derived.actionItems.map((item) => (
                  <article key={item.id} className={`action-item action-item-${item.tone}`}>
                    <span className="action-item-icon">
                      {item.tone === 'danger' || item.tone === 'warning' ? (
                        <IconAlertTriangle size={17} />
                      ) : (
                        <IconClock size={17} />
                      )}
                    </span>
                    <div className="action-item-content">
                      <div className="action-item-head">
                        <StatusBadge tone={item.tone}>{item.severityLabel}</StatusBadge>
                        <strong>{item.title}</strong>
                      </div>
                      <p>{item.description}</p>
                      <a href={item.href} className="action-item-cta">
                        {item.cta} <IconArrowRight size={13} />
                      </a>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <div className="action-item action-item-success">
                <span className="action-item-icon"><IconCheckCircle size={18} /></span>
                <div className="action-item-content">
                  <div className="action-item-head">
                    <StatusBadge tone="success">An toàn</StatusBadge>
                    <strong>Không có cảnh báo khẩn cấp trong phạm vi hiện tại</strong>
                  </div>
                  <p style={{ marginBottom: 0 }}>
                    Các mặt hàng đã cấu hình đều đủ ngưỡng an toàn và không phát sinh tỷ lệ hủy đơn bất thường.
                  </p>
                </div>
              </div>
            )}
          </section>

          {/* TIER 3: TREND & COMPOSITION CHARTS (ASYMMETRIC 2:1) */}
          {!isCentral && (
            <div className="dash-grid-asymmetric">
              <article className="dash-card">
                <div className="dash-card-title">
                  <div>
                    <h3>Xu hướng doanh thu theo thời gian</h3>
                    <p className="dash-card-sub">
                      Tổng giá trị đơn hoàn thành ({group === 'month' ? 'nhóm theo tháng' : 'nhóm theo ngày'}) · di chuột vào biểu đồ để xem chi tiết
                    </p>
                  </div>
                  {canViewReports && <a href="#/reports">
                    Xem Power BI <IconArrowRight size={13} />
                  </a>}
                </div>
                <RevenueTrendChart rows={data.trend} />
                {data.trend?.length > 0 && (
                  <details>
                    <summary>Xem bảng số liệu theo kỳ ({data.trend.length} kỳ)</summary>
                    <DataTable
                      headers={['Kỳ', 'Doanh thu', 'Đơn hoàn thành']}
                      alignRight={[1, 2]}
                      rows={data.trend.map((r) => [r.period, money(r.revenue), number(r.orders)])}
                    />
                  </details>
                )}
              </article>

              <article className="dash-card">
                <div className="dash-card-title">
                  <div>
                    <h3>Cơ cấu trạng thái đơn hàng</h3>
                    <p className="dash-card-sub">Tính theo ngày tạo đơn trong kỳ {from} – {to}</p>
                  </div>
                </div>
                <OrderStatusDonutChart rows={data.statuses} labels={STATUS_LABELS} />
              </article>
            </div>
          )}

          {/* TIER 4: DETAILED RANKINGS & REPLENISHMENT */}
          {!isCentral && (
            <div className="dash-grid">
              <article className="dash-card">
                <div className="dash-card-title">
                  <div>
                    <h3>Top 5 sản phẩm bán chạy</h3>
                    <p className="dash-card-sub">Xếp hạng theo số lượng SKU ghi trên đơn hoàn thành</p>
                  </div>
                  {canViewReports && <a href="#/reports">
                    Xem Power BI <IconArrowRight size={13} />
                  </a>}
                </div>
                <HorizontalRankChart
                  rows={(data.topProducts || []).map((r) => ({
                    name: r.name,
                    sub: r.unit || 'chưa rõ ĐVT',
                    value: r.quantity,
                  }))}
                  formatValue={(v, row) => `${number(v)} ${row.sub}`}
                />
              </article>

              {manager && (
                <article className="dash-card">
                  <div className="dash-card-title">
                    <div>
                      <h3>Doanh thu theo chi nhánh</h3>
                      <p className="dash-card-sub">So sánh đóng góp doanh thu và tỷ trọng giữa các chi nhánh</p>
                    </div>
                    {canViewReports && <a href="#/reports">
                      Xem Power BI <IconArrowRight size={13} />
                    </a>}
                  </div>
                  <HorizontalRankChart
                    rows={(data.branches || []).map((r) => ({
                      name: r.name,
                      sub: `${number(r.orders)} đơn`,
                      value: r.revenue,
                    }))}
                    formatValue={(v) => money(v)}
                    showShare
                  />
                </article>
              )}
            </div>
          )}

          {/* Inventory & Replenishment Priority Card */}
          <article className="dash-card">
            <div className="dash-card-title">
              <div>
                <h3>Tồn kho &amp; Mặt hàng cần bổ sung</h3>
                <p className="dash-card-sub">
                  {range?'Số dư cuối kỳ':'Số dư tức thời'} (Khả dụng = Ghi sổ − Đang giữ). Ngưỡng đỏ ≤ tối thiểu; vàng trong khoảng 100% – 120% ngưỡng.
                </p>
              </div>
              <a href="#/inventory">
                Quản lý tồn kho <IconArrowRight size={13} />
              </a>
            </div>

            <div className="dash-alerts">
              {data.alerts.map((row) => (
                <span key={row.type + row.level} className={`dash-level ${row.level}`}>
                  {row.type === 'Central' ? 'Kho tổng' : 'Chi nhánh'} · {LEVEL_LABELS[row.level]}: {number(row.count)}
                </span>
              ))}
            </div>

            <DataTable
              headers={['Mã / Sản phẩm', 'Kho', 'Ghi sổ', 'Giữ', 'Khả dụng', 'Ngưỡng', 'Mức cảnh báo']}
              alignRight={[2, 3, 4, 5]}
              rows={(data.replenishment || []).map((row) => [
                <>
                  <strong>{row.sku}</strong> · {row.name}
                  <div className="muted" style={{ fontSize: 11.5 }}>{row.unit || 'Chưa có ĐVT'}</div>
                </>,
                row.warehouseName,
                number(row.onHand),
                number(row.reserved),
                <strong>{number(row.available)}</strong>,
                number(row.minimum),
                <span className={`dash-level ${row.level}`}>{LEVEL_LABELS[row.level]}</span>,
              ])}
              empty="Không có mặt hàng ở mức đỏ hoặc vàng trong phạm vi hiện tại."
            />

            {data.inventory?.length > 0 && (
              <details>
                <summary>Xem tổng hợp tồn kho theo đơn vị tính ({data.inventory.length} đơn vị)</summary>
                <DataTable
                  headers={['Đơn vị tính', 'Ghi sổ', 'Đang giữ', 'Khả dụng', 'Dòng kho – SP']}
                  alignRight={[1, 2, 3, 4]}
                  rows={data.inventory.map((row) => [
                    row.unit || 'Chưa có đơn vị',
                    number(row.onHand),
                    number(row.reserved),
                    number(row.available),
                    number(row.items),
                  ])}
                />
              </details>
            )}
          </article>

          {/* TIER 5: RECENT TRANSACTIONS & OPERATIONAL DRILLDOWN */}
          <div className="dash-grid">
            {!isCentral && (
              <article className="dash-card">
                <div className="dash-card-title">
                  <div>
                    <h3>Đơn bán gần đây</h3>
                    <p className="dash-card-sub">5 đơn phát sinh gần nhất trong kỳ</p>
                  </div>
                  <a href="#/sales">
                    Xem tất cả <IconArrowRight size={13} />
                  </a>
                </div>
                <DataTable
                  headers={['Đơn / Khách hàng', 'Chi nhánh / Ngày tạo', 'Tổng tiền', 'Trạng thái']}
                  alignRight={[2]}
                  rows={data.recent.sales.map((row) => [
                    <>
                      <strong>{row.code}</strong>
                      <div className="muted" style={{ fontSize: 12 }}>{row.customer}</div>
                    </>,
                    <>
                      {row.branch}
                      <div className="muted" style={{ fontSize: 11.5 }}>{date(row.createdAt)}</div>
                    </>,
                    <strong>{money(row.total)}</strong>,
                    <StatusBadge tone={STATUS_TONE[row.status] || 'neutral'}>
                      {STATUS_LABELS[row.status] || row.status}
                    </StatusBadge>,
                  ])}
                />
              </article>
            )}

            {isCentral && (
              <article className="dash-card">
                <div className="dash-card-title">
                  <div>
                    <h3>Phiếu nhập kho tổng gần đây</h3>
                    <p className="dash-card-sub">5 phiếu nhập gần nhất trong kỳ</p>
                  </div>
                  <a href="#/purchases?view=central">
                    Xem tất cả <IconArrowRight size={13} />
                  </a>
                </div>
                <DataTable
                  headers={['Phiếu / Người lập', 'Ngày lập', 'Tổng tiền', 'Trạng thái']}
                  alignRight={[2]}
                  rows={(data.recent.centralIntakes ?? []).map((row) => [
                    <>
                      <strong>{row.code}</strong>
                      <div className="muted" style={{ fontSize: 12 }}>{row.employeeName}</div>
                    </>,
                    date(row.createdAt),
                    <strong>{money(row.total)}</strong>,
                    <StatusBadge tone={STATUS_TONE[row.status] || 'neutral'}>
                      {STATUS_LABELS[row.status] || row.status}
                    </StatusBadge>,
                  ])}
                />
              </article>
            )}

            <article className="dash-card">
              <div className="dash-card-title">
                <div>
                  <h3>Phiếu chuyển đến chi nhánh gần đây</h3>
                  <p className="dash-card-sub">Theo dõi luồng cấp hàng từ Kho tổng</p>
                </div>
                <a href="#/purchases?view=receipts">
                  Xem tất cả <IconArrowRight size={13} />
                </a>
              </div>
              <DataTable
                headers={['Phiếu', 'Kho đích / Ngày tạo', 'Trạng thái']}
                rows={data.recent.receipts.map((row) => [
                  <>
                    <strong>{row.code}</strong>
                    <div className="muted" style={{ fontSize: 12 }}>Từ Kho tổng</div>
                  </>,
                  <>
                    {row.destination}
                    <div className="muted" style={{ fontSize: 11.5 }}>{date(row.createdAt)}</div>
                  </>,
                  <StatusBadge tone={STATUS_TONE[row.status] || 'neutral'}>
                    {STATUS_LABELS[row.status] || row.status}
                  </StatusBadge>,
                ])}
              />
            </article>

            {!isCentral && manager && (
              <article className="dash-card">
                <div className="dash-card-title">
                  <div>
                    <h3>Kết quả bán theo nhân viên</h3>
                    <p className="dash-card-sub">Tổng hợp theo đơn hoàn thành thực tế</p>
                  </div>
                </div>
                <DataTable
                  headers={['Nhân viên / Chi nhánh', 'Đơn hoàn tất', 'Giá trị bán']}
                  alignRight={[1, 2]}
                  rows={data.employeeSales.map((row) => [
                    <>
                      <strong>{row.name}</strong>
                      <div className="muted" style={{ fontSize: 12 }}>{row.branch}</div>
                    </>,
                    number(row.orders),
                    <strong>{money(row.revenue)}</strong>,
                  ])}
                />
              </article>
            )}

            <article className="dash-card">
              <div className="dash-card-title">
                <div>
                  <h3>Biến động kho gần đây</h3>
                  <p className="dash-card-sub">5 giao dịch nhập / xuất / chuyển kho mới nhất</p>
                </div>
                <a href="#/inventory">
                  Lịch sử kho <IconArrowRight size={13} />
                </a>
              </div>
              {data.capabilities.movements ? (
                <DataTable
                  headers={['Sản phẩm / Kho', 'Loại', 'Thay đổi', 'Thời gian']}
                  alignRight={[2]}
                  rows={data.recent.movements.map((row) => [
                    <>
                      <strong>{row.name}</strong>
                      <div className="muted" style={{ fontSize: 12 }}>{row.warehouse}</div>
                    </>,
                    <StatusBadge tone="neutral">{row.type}</StatusBadge>,
                    <strong>{`${number(row.quantity)} ${row.unit || ''}`}</strong>,
                    date(row.at),
                  ])}
                />
              ) : (
                <p className="dash-empty">Backend chưa được cấp quyền đọc lịch sử biến động kho.</p>
              )}
            </article>
          </div>

        </>
      )}
    </section>
  );
}
