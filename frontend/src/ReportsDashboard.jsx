import { analyticsPath } from './AnalyticsView.jsx';
import React, { useEffect, useMemo, useState } from 'react';
import { formatMoney } from './money.js';
import { HorizontalRankChart, RevenueTrendChart, YearComparisonChart } from './components/Charts.jsx';
import { IconArrowRight, IconRefresh } from './components/Icons.jsx';
import { InlineAlert, SkeletonKpiGrid, SkeletonTable, StatusBadge } from './components/UiPrimitives.jsx';

const vnDay = (date) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).format(date);
const shiftDay = (date, days) => {
  const value = new Date(`${date}T12:00:00+07:00`);
  value.setUTCDate(value.getUTCDate() + days);
  return vnDay(value);
};
const integer = (value) => BigInt(String(value ?? 0)).toLocaleString('vi-VN');
const minor = (value) => BigInt(String(value ?? 0).replace('.', ''));
const moneyCents = (value) => {
  const n = BigInt(value);
  const sign = n < 0n ? '-' : '';
  const a = n < 0n ? -n : n;
  return `${sign}${a / 100n}.${String(a % 100n).padStart(2, '0')}`;
};
const eventDefaults = () => {
  const today = vnDay(new Date());
  const previousEnd = new Date(`${today}T00:00:00Z`);
  previousEnd.setUTCDate(0);
  const referenceTo = previousEnd.toISOString().slice(0, 10);
  return {
    eventName: 'Mùa / sự kiện sắp tới',
    eventFrom: shiftDay(today, 1),
    eventTo: shiftDay(today, 30),
    referenceFrom: referenceTo.slice(0, 8) + '01',
    referenceTo,
  };
};
const eventKey = (user) => `reports-stock-event-${user.role}-${user.storeId ?? 'all'}`;
function readMode(user) {
  try {
    return localStorage.getItem(`reports-stock-mode-${user.role}-${user.storeId ?? 'all'}`) === 'seasonal'
      ? 'seasonal'
      : 'fixed';
  } catch {
    return 'fixed';
  }
}
function readEvent(key) {
  try {
    const saved = JSON.parse(localStorage.getItem(key) || 'null');
    if (
      saved &&
      ['eventName', 'eventFrom', 'eventTo', 'referenceFrom', 'referenceTo'].every((f) => typeof saved[f] === 'string')
    )
      return saved;
  } catch {
    /* Use current defaults */
  }
  return eventDefaults();
}
async function getJSON(path, signal) {
  const response = await fetch(analyticsPath(path), { signal });
  const body = await response.json();
  if (!response.ok) throw new Error(body.message || 'Không thể tải dữ liệu dashboard.');
  return body;
}
async function inventoryAll(query, signal) {
  const first = await getJSON(`/api/reports/inventory?${new URLSearchParams({ ...query, page: 1, pageSize: 100 })}`, signal);
  const rows = [...first.data];
  for (let page = 2; rows.length < first.pagination.total && page <= 100; page += 1) {
    const next = await getJSON(`/api/reports/inventory?${new URLSearchParams({ ...query, page, pageSize: 100 })}`, signal);
    rows.push(...next.data);
  }
  if (rows.length < first.pagination.total) {
    throw new Error('Dữ liệu tồn kho quá lớn để hiển thị đầy đủ trên dashboard. Hãy lọc theo chi nhánh hoặc danh mục.');
  }
  return { ...first, data: rows };
}
async function reportAll(kind, query, signal) {
  const first = await getJSON(`/api/reports/${kind}?${new URLSearchParams({ ...query, page: 1, pageSize: 100 })}`, signal);
  const rows = [...first.data];
  for (let page = 2; rows.length < first.pagination.total && page <= 100; page += 1) {
    const next = await getJSON(`/api/reports/${kind}?${new URLSearchParams({ ...query, page, pageSize: 100 })}`, signal);
    rows.push(...next.data);
  }
  if (rows.length < first.pagination.total) {
    throw new Error('Báo cáo quá lớn để hiển thị đầy đủ trên dashboard. Hãy thu hẹp khoảng thời gian.');
  }
  return { ...first, data: rows };
}

function InventoryAlerts({ rows, filters, user, onRefresh }) {
  const key = eventKey(user);
  const [mode, setMode] = useState(() => readMode(user));
  const [event, setEvent] = useState(() => readEvent(key));
  const [submittedEvent, setSubmittedEvent] = useState(() => readEvent(key));
  const [seasonal, setSeasonal] = useState(null);
  const [seasonLoading, setSeasonLoading] = useState(false);
  const [seasonError, setSeasonError] = useState('');

  const low = useMemo(() => rows.filter((row) => row.minimum != null && BigInt(row.usable) < BigInt(row.minimum)), [rows]);
  const high = useMemo(() => rows.filter((row) => row.maximum != null && BigInt(row.available) > BigInt(row.maximum)), [rows]);
  const noThreshold = useMemo(() => rows.filter((row) => row.minimum == null), [rows]);
  const expiring = useMemo(() => rows.filter((row) => BigInt(row.expiring) > 0n), [rows]);
  const expired = useMemo(() => rows.filter((row) => BigInt(row.expired) > 0n), [rows]);

  useEffect(() => {
    try {
      localStorage.setItem(`reports-stock-mode-${user.role}-${user.storeId ?? 'all'}`, mode);
    } catch {
      /* ignore */
    }
  }, [mode, user.role, user.storeId]);

  useEffect(() => {
    if (mode !== 'seasonal') return undefined;
    const controller = new AbortController();
    setSeasonal(null);
    setSeasonError('');
    setSeasonLoading(true);
    const params = new URLSearchParams({
      ...submittedEvent,
      ...(filters.storeId ? { storeId: filters.storeId } : {}),
      ...(filters.categoryId ? { categoryId: filters.categoryId } : {}),
    });
    getJSON(`/api/reports/inventory/seasonal?${params}`, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setSeasonal(result);
      })
      .catch((error) => {
        if (error.name !== 'AbortError') setSeasonError(error.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setSeasonLoading(false);
      });
    return () => controller.abort();
  }, [mode, submittedEvent, filters.storeId, filters.categoryId, onRefresh]);

  function change(field, value) {
    setEvent((current) => ({ ...current, [field]: value }));
  }

  return (
    <section className="bi-card">
      <div className="dash-card-title">
        <div>
          <h3>Cảnh báo tồn kho theo sản phẩm</h3>
          <p className="dash-card-sub">Chọn chế độ đánh giá tồn kho; số lượng giữ nguyên đơn vị của từng SKU.</p>
        </div>
        <a href="#/inventory?smart=1">
          Mở cảnh báo 3 chế độ <IconArrowRight size={13} />
        </a>
      </div>

      <div className="segmented-tabs" role="group" aria-label="Chế độ cảnh báo tồn kho">
        <button type="button" aria-pressed={mode === 'fixed'} onClick={() => setMode('fixed')}>
          Ngưỡng tùy chỉnh
        </button>
        <button type="button" aria-pressed={mode === 'seasonal'} onClick={() => setMode('seasonal')}>
          Mùa / sự kiện lịch sử
        </button>
      </div>

      {mode === 'fixed' ? (
        <>
          <div className="bi-kpis" style={{ marginBottom: 14 }}>
            <article className={low.length ? 'bi-kpi-warning' : ''}>
              <small>Dưới ngưỡng thấp</small>
              <strong>{integer(low.length)}</strong>
            </article>
            <article>
              <small>Vượt ngưỡng cao</small>
              <strong>{integer(high.length)}</strong>
            </article>
            <article>
              <small>Chưa cấu hình</small>
              <strong>{integer(noThreshold.length)}</strong>
            </article>
            <article>
              <small>Sắp hết hạn (7 ngày)</small>
              <strong>{integer(expiring.length)}</strong>
            </article>
            <article className={expired.length ? 'bi-kpi-danger' : ''}>
              <small>Có lô đã hết hạn</small>
              <strong>{integer(expired.length)}</strong>
            </article>
          </div>

          <div className="account-table">
            <table>
              <thead>
                <tr>
                  <th>Sản phẩm</th>
                  <th>Kho</th>
                  <th className="num">Còn hạn bán/xuất</th>
                  <th className="num">Ngưỡng</th>
                  <th className="num">Thiếu ngưỡng</th>
                  <th>Trạng thái</th>
                </tr>
              </thead>
              <tbody>
                {[...low]
                  .sort((a, b) => Number(BigInt(a.usable) - BigInt(a.minimum) - (BigInt(b.usable) - BigInt(b.minimum))))
                  .slice(0, 12)
                  .map((row) => (
                    <tr key={`${row.warehouseId}-${row.productId}`}>
                      <td>
                        <strong>{row.sku}</strong> · {row.name}
                        <div className="muted" style={{ fontSize: 11.5 }}>{row.unit || 'Chưa có đơn vị'}</div>
                      </td>
                      <td>{row.warehouse}</td>
                      <td className="num">{integer(row.usable)}</td>
                      <td className="num">{integer(row.minimum)}</td>
                      <td className="num">
                        <strong className="bi-danger">{integer(BigInt(row.minimum) - BigInt(row.usable))}</strong>
                      </td>
                      <td>
                        <StatusBadge tone="danger">Cần xem xét nhập</StatusBadge>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
            {!low.length && <p className="dash-empty" style={{ padding: '14px 16px' }}>Không có sản phẩm dưới ngưỡng trong phạm vi hiện tại.</p>}
          </div>
        </>
      ) : (
        <>
          <p className="dash-card-sub">
            Đối chiếu kỳ sự kiện sắp tới với giai đoạn lịch sử tương tự để ước tính nhu cầu và mức thiếu hụt tồn khả dụng.
          </p>
          <div className="account-form bi-event-form">
            <label>
              Tên mùa / sự kiện
              <input maxLength="80" value={event.eventName} onChange={(e) => change('eventName', e.target.value)} />
            </label>
            <label>
              Bắt đầu sự kiện
              <input type="date" value={event.eventFrom} onChange={(e) => change('eventFrom', e.target.value)} />
            </label>
            <label>
              Kết thúc sự kiện
              <input type="date" value={event.eventTo} onChange={(e) => change('eventTo', e.target.value)} />
            </label>
            <label>
              Từ ngày lịch sử
              <input type="date" value={event.referenceFrom} onChange={(e) => change('referenceFrom', e.target.value)} />
            </label>
            <label>
              Đến ngày lịch sử
              <input type="date" value={event.referenceTo} onChange={(e) => change('referenceTo', e.target.value)} />
            </label>
            <button
              type="button"
              onClick={() => {
                const selected = { ...event };
                try {
                  localStorage.setItem(key, JSON.stringify(selected));
                } catch {
                  /* ignore */
                }
                setSubmittedEvent(selected);
              }}
            >
              Phân tích kỳ sự kiện
            </button>
          </div>

          {seasonLoading && <SkeletonTable rows={3} cols={5} />}
          {seasonError && <InlineAlert tone="error">{seasonError}</InlineAlert>}
          {seasonal && (
            <>
              <div className="bi-kpis" style={{ marginBottom: 12 }}>
                <article className={seasonal.summary.productCount ? 'bi-kpi-warning' : ''}>
                  <small>Dòng kho có nguy cơ thiếu</small>
                  <strong>{integer(seasonal.summary.productCount)}</strong>
                </article>
                <article>
                  <small>Số ngày kỳ sự kiện</small>
                  <strong>{integer(seasonal.event.days)}</strong>
                </article>
                <article>
                  <small>Dòng kho có lịch sử kỳ gốc</small>
                  <strong>{integer(seasonal.historicalProducts)}</strong>
                </article>
              </div>
              <p className="dash-context" style={{ marginBottom: 8 }}>
                {seasonal.event.name}: {seasonal.event.from} – {seasonal.event.to} · đối chiếu với{' '}
                {seasonal.reference.from} – {seasonal.reference.to}.
              </p>
              <div className="account-table">
                <table>
                  <thead>
                    <tr>
                      <th>Sản phẩm</th>
                      <th>Chi nhánh</th>
                      <th className="num">Đã bán kỳ gốc</th>
                      <th className="num">Còn hạn bán/xuất</th>
                      <th className="num">Nhu cầu ước tính</th>
                      <th className="num">Thiếu ước tính</th>
                    </tr>
                  </thead>
                  <tbody>
                    {seasonal.data.map((row) => (
                      <tr key={`${row.warehouseId}-${row.sku}`}>
                        <td>
                          <strong>{row.sku}</strong> · {row.name}
                          <div className="muted" style={{ fontSize: 11.5 }}>{row.unit}</div>
                        </td>
                        <td>{row.warehouse}</td>
                        <td className="num">{integer(row.referenceSold)}</td>
                        <td className="num">{integer(row.available)}</td>
                        <td className="num">{integer(row.expectedDemand)}</td>
                        <td className="num">
                          <strong className="bi-danger">{integer(row.suggestedQuantity)}</strong>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!seasonal.historicalProducts && (
                  <p className="dash-empty" style={{ padding: '14px 16px' }}>
                    Không có sản phẩm bán trong kỳ tham chiếu.
                  </p>
                )}
                {seasonal.historicalProducts > 0 && !seasonal.data.length && (
                  <p className="dash-empty" style={{ padding: '14px 16px' }}>
                    Tồn khả dụng hiện đủ cho nhu cầu ước tính trong kỳ sự kiện.
                  </p>
                )}
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
}

export default function ReportsDashboard({ user, filters, refreshKey }) {
  const isWarehouseMgr = user.role === 'WarehouseManager';
  const [data, setData] = useState(null);
  const [inventory, setInventory] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    setData(null);
    setInventory([]);
    const base = {
      from: filters.from,
      to: filters.to,
      ...(!isWarehouseMgr && filters.storeId ? { storeId: filters.storeId } : {}),
      ...(filters.categoryId ? { categoryId: filters.categoryId } : {}),
    };
    const calls = isWarehouseMgr
      ? [
          getJSON(`/api/reports/purchases?${new URLSearchParams({ ...base, page: 1, pageSize: 100 })}`, controller.signal),
          inventoryAll({ ...(filters.categoryId ? { categoryId: filters.categoryId } : {}) }, controller.signal),
        ]
      : [
          reportAll('sales', { ...base, group: filters.group || 'day' }, controller.signal),
          getJSON(`/api/reports/products?${new URLSearchParams({ ...base, sort: 'revenue', page: 1, pageSize: 8 })}`, controller.signal),
          inventoryAll(
            { ...(filters.storeId ? { storeId: filters.storeId } : {}), ...(filters.categoryId ? { categoryId: filters.categoryId } : {}) },
            controller.signal
          ),
        ];
    Promise.all(calls)
      .then((results) => {
        if (controller.signal.aborted) return;
        if (isWarehouseMgr) {
          const [purchases, stock] = results;
          setData({ purchases });
          setInventory(stock.data);
        } else {
          const [sales, products, stock] = results;
          setData({ sales, products });
          setInventory(stock.data);
        }
      })
      .catch((err) => {
        if (err.name !== 'AbortError') setError(err.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [isWarehouseMgr, filters.from, filters.to, filters.storeId, filters.categoryId, filters.group, refreshKey, reload]);

  const stockCounts = useMemo(
    () => ({
      skus: new Set(inventory.map((row) => `${row.warehouseId}:${row.productId}`)).size,
      low: inventory.filter((row) => row.minimum != null && BigInt(row.available) < BigInt(row.minimum)).length,
      expiring: inventory.filter((row) => BigInt(row.expiring) > 0n).length,
      expired: inventory.filter((row) => BigInt(row.expired) > 0n).length,
      expiryRows: new Set(
        inventory
          .filter((row) => BigInt(row.expiring) > 0n || BigInt(row.expired) > 0n)
          .map((row) => `${row.warehouseId}:${row.productId}`)
      ).size,
    }),
    [inventory]
  );

  if (isWarehouseMgr) {
    const breakdown = data?.purchases?.breakdown ?? [];
    const intake = breakdown.find((b) => b.sourceType === 'CentralIntake') ?? { documents: 0, amount: '0.00' };
    const transfer = breakdown.find((b) => b.sourceType === 'Transfer') ?? { documents: 0, amount: '0.00' };
    return (
      <div className="bi-dashboard">
        <div className="bi-dashboard-heading">
          <div>
            <span className="eyebrow">KHO TỔNG · PHÂN TÍCH</span>
            <h2>Tổng quan nhập kho &amp; cấp hàng</h2>
            <p>Số liệu nhập nguồn và điều chuyển xuống chi nhánh đã hoàn tất.</p>
          </div>
          <button type="button" className="btn-secondary" disabled={loading} onClick={() => setReload((v) => v + 1)}>
            <IconRefresh size={15} /> Tải lại
          </button>
        </div>
        {loading && <SkeletonKpiGrid count={5} />}
        {error && <InlineAlert tone="error">{error}</InlineAlert>}
        {data && (
          <>
            <div className="bi-kpis">
              <article className="kpi-featured">
                <small>Nhập kho tổng (Vinamilk)</small>
                <strong>{formatMoney(intake.amount)}</strong>
                <span>{integer(intake.documents)} phiếu đã xác nhận</span>
              </article>
              <article>
                <small>Xuất cấp cho chi nhánh</small>
                <strong>{formatMoney(transfer.amount)}</strong>
                <span>{integer(transfer.documents)} phiếu đã nhận · giá vốn lô</span>
              </article>
              <article>
                <small>Mặt hàng tại kho tổng</small>
                <strong>{integer(stockCounts.skus)}</strong>
                <span>Tồn hiện tại trong phạm vi lọc</span>
              </article>
              <article className={stockCounts.low ? 'bi-kpi-warning' : ''}>
                <small>Dưới ngưỡng tồn tối thiểu</small>
                <strong>{integer(stockCounts.low)}</strong>
                <span>Theo ngưỡng cấu hình kho tổng</span>
              </article>
              <article className={stockCounts.expiryRows ? 'bi-kpi-danger' : ''}>
                <small>Mặt hàng có lô cần chú ý</small>
                <strong>{integer(stockCounts.expiryRows)}</strong>
                <span>Sắp hết hạn hoặc đã hết hạn</span>
              </article>
            </div>
            <section className="bi-card">
              <h3>Cảnh báo tồn kho tổng</h3>
              <div className="account-table">
                <table>
                  <thead>
                    <tr>
                      <th>Sản phẩm</th>
                      <th className="num">Ghi sổ</th>
                      <th className="num">Giữ chỗ</th>
                      <th className="num">Khả dụng</th>
                      <th className="num">Ngưỡng thấp</th>
                      <th className="num">Sắp hết hạn</th>
                    </tr>
                  </thead>
                  <tbody>
                    {inventory
                      .filter(
                        (r) =>
                          (r.minimum != null && BigInt(r.usable) < BigInt(r.minimum)) ||
                          BigInt(r.expiring) > 0n ||
                          BigInt(r.expired) > 0n
                      )
                      .slice(0, 15)
                      .map((r) => (
                        <tr key={`${r.warehouseId}-${r.productId}`}>
                          <td>
                            <strong>{r.sku}</strong> · {r.name}
                          </td>
                          <td className="num">{integer(r.onHand)}</td>
                          <td className="num">{integer(r.reserved)}</td>
                          <td className="num"><strong>{integer(r.available)}</strong></td>
                          <td className="num">{r.minimum != null ? integer(r.minimum) : '—'}</td>
                          <td className="num">{integer(r.expiring)}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}
      </div>
    );
  }

  const trend = data?.sales.data ?? [];
  const revenue = data?.sales.summary?.revenue ?? '0.00';
  const averageCents = data?.sales.summary?.orders
    ? BigInt(String(revenue).replace('.', '')) / BigInt(data.sales.summary.orders)
    : 0n;
  const average = `${averageCents / 100n}.${String(averageCents % 100n).padStart(2, '0')}`;
  const monthly = new Map(trend.map((row) => [row.period, minor(row.revenue)]));
  const hasYearComparison =
    data?.sales.source?.mode === 'simulation' &&
    filters.group === 'month' &&
    filters.from <= '2025-01-01' &&
    filters.to >= '2026-11-30';
  const yearComparison = Array.from({ length: 11 }, (_, index) => {
    const month = String(index + 1).padStart(2, '0');
    const prior = monthly.get(`2025-${month}`) ?? 0n;
    const current = monthly.get(`2026-${month}`) ?? 0n;
    return { month, prior, current, difference: current - prior };
  });
  const totalPrior = yearComparison.reduce((n, row) => n + row.prior, 0n);
  const totalCurrent = yearComparison.reduce((n, row) => n + row.current, 0n);
  const totalDifference = totalCurrent - totalPrior;
  const pct =
    totalPrior === 0n
      ? '—'
      : `${totalDifference >= 0n ? '+' : ''}${(Number((totalDifference * 10000n) / totalPrior) / 100).toLocaleString('vi-VN', {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })}%`;

  return (
    <div className="bi-dashboard">
      <div className="bi-dashboard-heading">
        <div>
          <span className="eyebrow">BUSINESS INTELLIGENCE</span>
          <h2>Dashboard phân tích kinh doanh</h2>
          <p>Dữ liệu giao dịch đã ghi nhận · bộ lọc chi nhánh, danh mục và thời gian được áp dụng đồng nhất.</p>
        </div>
        <button type="button" className="btn-secondary" disabled={loading} onClick={() => setReload((v) => v + 1)}>
          <IconRefresh size={15} /> Tải lại
        </button>
      </div>

      {loading && (
        <>
          <SkeletonKpiGrid count={5} />
          <SkeletonTable rows={4} cols={4} />
        </>
      )}
      {error && <InlineAlert tone="error">{error}</InlineAlert>}

      {data && (
        <>
          <div className="bi-kpis">
            <article className="kpi-featured">
              <small>Giá trị bán trong kỳ</small>
              <strong>{formatMoney(revenue)}</strong>
              <span>{integer(data.sales.summary.orders)} đơn hoàn tất</span>
            </article>
            <article>
              <small>Giá trị trung bình / đơn</small>
              <strong>{formatMoney(average)}</strong>
              <span>AOV thực tế trong kỳ</span>
            </article>
            <article>
              <small>Dòng kho – sản phẩm</small>
              <strong>{integer(stockCounts.skus)}</strong>
              <span>Tồn hiện tại trong phạm vi lọc</span>
            </article>
            <article className={stockCounts.low ? 'bi-kpi-warning' : ''}>
              <small>Dưới ngưỡng tồn tối thiểu</small>
              <strong>{integer(stockCounts.low)}</strong>
              <span>Theo ngưỡng từng kho – SKU</span>
            </article>
            <article className={stockCounts.expiryRows ? 'bi-kpi-danger' : ''}>
              <small>Dòng kho có lô cần chú ý</small>
              <strong>{integer(stockCounts.expiryRows)}</strong>
              <span>Sắp hết hạn hoặc đã hết hạn</span>
            </article>
          </div>

          <div className="dash-grid-asymmetric">
            <section className="bi-card">
              <h3>Diễn biến giá trị bán theo kỳ</h3>
              <p className="dash-card-sub">Đơn hoàn thành · di chuột vào biểu đồ để đối chiếu doanh thu và số đơn</p>
              <RevenueTrendChart rows={trend} />
            </section>

            <section className="bi-card">
              <h3>Top sản phẩm theo doanh thu</h3>
              <p className="dash-card-sub">Xếp hạng 6 sản phẩm có giá trị bán cao nhất trong kỳ</p>
              <HorizontalRankChart
                rows={data.products.data.slice(0, 6).map((r) => ({
                  name: r.name,
                  value: Number(r.revenue || 0),
                }))}
                formatValue={(v) => formatMoney(v)}
                showShare
              />
            </section>
          </div>

          {hasYearComparison && (
            <section className="bi-card">
              <div className="dash-card-title">
                <div>
                  <h3>So sánh cùng kỳ: Tháng 1–11/2025 vs Tháng 1–11/2026</h3>
                  <p className="dash-card-sub">
                    So sánh đồng đều 11 tháng để đánh giá tăng trưởng YoY.
                  </p>
                </div>
                <StatusBadge tone={totalDifference >= 0n ? 'success' : 'danger'}>YoY {pct}</StatusBadge>
              </div>

              <div className="hr-summary">
                <p>
                  Tổng 11 tháng 2025
                  <strong>{formatMoney(moneyCents(totalPrior))}</strong>
                </p>
                <p>
                  Tổng 11 tháng 2026
                  <strong>{formatMoney(moneyCents(totalCurrent))}</strong>
                </p>
                <p>
                  Chênh lệch YoY
                  <strong>
                    {formatMoney(moneyCents(totalDifference))} ({pct})
                  </strong>
                </p>
              </div>

              <YearComparisonChart rows={yearComparison} />

              <details>
                <summary>Xem bảng chi tiết từng tháng 2025 vs 2026</summary>
                <div className="account-table">
                  <table>
                    <thead>
                      <tr>
                        <th>Tháng</th>
                        <th className="num">2025</th>
                        <th className="num">2026</th>
                        <th className="num">Chênh lệch giá trị</th>
                      </tr>
                    </thead>
                    <tbody>
                      {yearComparison.map((row) => (
                        <tr key={row.month}>
                          <td>Tháng {row.month}</td>
                          <td className="num">{formatMoney(moneyCents(row.prior))}</td>
                          <td className="num">{formatMoney(moneyCents(row.current))}</td>
                          <td className="num">{formatMoney(moneyCents(row.difference))}</td>
                        </tr>
                      ))}
                      <tr>
                        <th>Tổng cùng kỳ</th>
                        <th className="num">{formatMoney(moneyCents(totalPrior))}</th>
                        <th className="num">{formatMoney(moneyCents(totalCurrent))}</th>
                        <th className="num">
                          {formatMoney(moneyCents(totalDifference))} ({pct})
                        </th>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </details>
            </section>
          )}

          <InventoryAlerts rows={inventory} filters={filters} user={user} onRefresh={reload} />

        </>
      )}
    </div>
  );
}
