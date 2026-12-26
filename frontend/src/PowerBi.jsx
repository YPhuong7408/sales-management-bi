import React, { useEffect, useState } from 'react';
import { formatMoney } from './money.js';
import { DualLineChart, HorizontalRankChart, VerticalBarChart } from './components/Charts.jsx';
import { IconCheckCircle, IconRefresh, IconTrendingUp, IconWallet } from './components/Icons.jsx';
import { InlineAlert, SkeletonKpiGrid, SkeletonTable, StatusBadge } from './components/UiPrimitives.jsx';

const num = (v) => Number(v || 0).toLocaleString('vi-VN');
const vnTime = (v) => (v ? new Date(v).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }) : '—');

export default function PowerBi({ role }) {
  const isWarehouseMgr = role === 'WarehouseManager';
  const scopeLabel =
    role === 'StoreManager'
      ? 'Kinh doanh & Tồn kho chi nhánh'
      : isWarehouseMgr
        ? 'Nhập hàng, Cấp hàng & Tồn kho tổng'
        : 'Toàn hệ thống chuỗi 5 chi nhánh & Kho tổng';

  const [report, setReport] = useState(null);
  const [dw, setDw] = useState(null);
  const [dwLoading, setDwLoading] = useState(true);
  const [dwError, setDwError] = useState('');
  const [year, setYear] = useState('');
  const [storeId, setStoreId] = useState('');
  const [tab, setTab] = useState(isWarehouseMgr ? 'supply' : 'overview');
  const [revision, setRevision] = useState(0);

  // 1. Load Power BI Service Embed config (when published to app.powerbi.com)
  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/reports/power-bi', { signal: controller.signal })
      .then(async (response) => {
        if (response.status === 403) return { error: 'Tài khoản chưa có quyền xem báo cáo này.' };
        const data = await response.json();
        if (data.error === 'INVALID_POWER_BI_URL') {
          return { error: 'Liên kết chưa đúng. Hãy dùng URL reportEmbed của Power BI Service.' };
        }
        if (!response.ok || !Object.hasOwn(data, 'url')) throw new Error();
        return data;
      })
      .then((data) => {
        if (!controller.signal.aborted) setReport(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setReport({ error: 'Không tải được cấu hình Power BI Service.' });
      });
    return () => controller.abort();
  }, [revision]);

  // 2. Load Star Schema Data Warehouse analytics (QuanLyBanHangBI_DW after SSIS ETL)
  useEffect(() => {
    const controller = new AbortController();
    setDwLoading(true);
    setDwError('');
    const q = new URLSearchParams({
      ...(year ? { year } : {}),
      ...(role === 'Admin' && storeId ? { storeId } : {}),
    });
    fetch(`/api/reports/dw-analytics?${q}`, { signal: controller.signal })
      .then(async (r) => {
        const body = await r.json();
        if (!r.ok) throw new Error(body.message || 'Không thể kết nối Kho dữ liệu QuanLyBanHangBI_DW.');
        return body;
      })
      .then((data) => {
        if (!controller.signal.aborted) setDw(data);
      })
      .catch((err) => {
        if (err.name !== 'AbortError') setDwError(err.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setDwLoading(false);
      });
    return () => controller.abort();
  }, [role, year, storeId, revision]);

  const k = dw?.kpis;
  const batch = dw?.etlBatch;

  return (
    <section className="accounts-panel" aria-label="Power BI và Kho dữ liệu Star Schema">
      <div className="panel-title-row">
        <div>
          <span className="eyebrow">DATA WAREHOUSE · SSIS ETL · POWER BI</span>
          <h2>Phân tích Business Intelligence · {scopeLabel}</h2>
        </div>
        <div className="warehouse-actions" style={{ margin: 0 }}>
          {report?.url && document.fullscreenEnabled && (
            <button
              type="button"
              className="btn-secondary btn-sm"
              onClick={(e) =>
                e.currentTarget
                  .closest('section')
                  .querySelector('iframe')
                  ?.requestFullscreen()
                  .catch(() => setReport({ ...report, fullscreenFailed: true }))
              }
            >
              Toàn màn hình Power BI
            </button>
          )}
          <button type="button" className="btn-secondary btn-sm" onClick={() => setRevision((n) => n + 1)}>
            <IconRefresh size={14} /> Làm mới DW
          </button>
        </div>
      </div>

      {/* ETL Lineage & Reconciliation Verification Bar */}
      {batch && (
        <div className="notice" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <IconCheckCircle size={16} />
            <strong>Nguồn Star Schema:</strong>
            <span>
              <code>{batch.SourceDatabase}</code> → SSIS ETL (<strong>Batch #{batch.BatchId}</strong>) →{' '}
              <code>QuanLyBanHangBI_DW</code>
            </span>
            <StatusBadge tone={batch.ReconciliationPassed ? 'success' : 'danger'}>
              {batch.ReconciliationPassed ? 'Đối soát OLTP = DW khớp 100%' : 'Cần kiểm tra đối soát'}
            </StatusBadge>
          </div>
          <span className="muted" style={{ fontSize: 12 }}>
            Cập nhật ETL: {vnTime(batch.CompletedAtUTC)} · {num(batch.FactSalesRows)} dòng bán · {num(batch.FactTransferRows)} dòng cấp hàng
          </span>
        </div>
      )}

      {/* Embedded Power BI Service iframe when configured in backend/.env */}
      {report?.error && (
        <div style={{ marginBottom: 14 }}>
          <InlineAlert tone="warning" title="Trạng thái Power BI Service">{report.error}</InlineAlert>
        </div>
      )}

      {report?.url && (
        <div className="bi-card" style={{ marginBottom: 18 }}>
          <div className="dash-card-title">
            <div>
              <h3>Báo cáo nhúng trực tiếp từ Microsoft Power BI Service</h3>
              <p className="dash-card-sub">
                Đăng nhập tài khoản Microsoft tổ chức nếu được yêu cầu ·{' '}
                <a href={report.url} target="_blank" rel="noopener noreferrer">
                  Mở trong tab mới ↗
                </a>
              </p>
            </div>
            <StatusBadge tone="success">Power BI Cloud Live</StatusBadge>
          </div>
          {report.fullscreenFailed && <InlineAlert tone="warning">Không thể bật toàn màn hình. Hãy mở trong tab mới.</InlineAlert>}
          <iframe
            title="Báo cáo phân tích Power BI"
            src={report.url}
            allowFullScreen
            style={{ width: '100%', height: '72vh', minHeight: 460, border: '1px solid var(--border)', borderRadius: 10 }}
          />
        </div>
      )}

      {/* Star Schema Slicers & Navigation Tabs */}
      <div className="filter-bar" style={{ marginBottom: 14 }}>
        <label style={{ maxWidth: 180 }}>
          Năm phân tích (DimDate)
          <select value={year} onChange={(e) => setYear(e.target.value)}>
            <option value="">Toàn kỳ (2024 – 2026)</option>
            {(dw?.options?.years || []).map((y) => (
              <option key={y} value={y}>
                Năm {y}
              </option>
            ))}
          </select>
        </label>
        {role === 'Admin' && (
          <label style={{ maxWidth: 260 }}>
            Chi nhánh (DimStore)
            <select value={storeId} onChange={(e) => setStoreId(e.target.value)}>
              <option value="">Toàn chuỗi 5 chi nhánh</option>
              {(dw?.options?.stores || []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code} · {s.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <div className="filter-bar-actions">
          <div className="segmented-tabs" role="group" aria-label="Trang phân tích Star Schema" style={{ margin: 0 }}>
            {!isWarehouseMgr && (
              <>
                <button type="button" aria-pressed={tab === 'overview'} onClick={() => setTab('overview')}>
                  1. Doanh thu &amp; Lợi nhuận
                </button>
                <button type="button" aria-pressed={tab === 'products'} onClick={() => setTab('products')}>
                  2. Sản phẩm &amp; Hành vi
                </button>
                <button type="button" aria-pressed={tab === 'people'} onClick={() => setTab('people')}>
                  3. Khách hàng &amp; Nhân sự
                </button>
              </>
            )}
            <button type="button" aria-pressed={tab === 'supply'} onClick={() => setTab('supply')}>
              {isWarehouseMgr ? 'Cung – Xuất – Tồn Kho tổng' : '4. Cung – Xuất – Tồn'}
            </button>
          </div>
        </div>
      </div>

      {dwLoading && (
        <>
          <SkeletonKpiGrid count={5} />
          <div style={{ marginTop: 14 }}>
            <SkeletonTable rows={5} cols={5} />
          </div>
        </>
      )}

      {dwError && <InlineAlert tone="error" title="Lỗi đọc Data Warehouse">{dwError}</InlineAlert>}

      {!dwLoading && !dwError && dw && k && (
        <div className="bi-dashboard" style={{ marginTop: 0 }}>
          {/* TAB 1: REVENUE & GROSS PROFIT */}
          {tab === 'overview' && !isWarehouseMgr && (
            <>
              <div className="kpi-grid">
                <article className="kpi-card kpi-featured">
                  <div className="kpi-head">
                    <p className="kpi-label">Doanh thu thuần (DW)</p>
                    <span className="kpi-icon-wrap"><IconWallet size={16} /></span>
                  </div>
                  <strong className="kpi-value">{formatMoney(k.netRevenue)}</strong>
                  <span className="kpi-sub">{num(k.completedOrders)} đơn hoàn tất · SL {num(k.unitsSold)}</span>
                </article>
                <article className="kpi-card kpi-success">
                  <div className="kpi-head">
                    <p className="kpi-label">Lợi nhuận gộp (Gross Profit)</p>
                    <span className="kpi-icon-wrap"><IconTrendingUp size={16} /></span>
                  </div>
                  <strong className="kpi-value">{formatMoney(k.grossProfit)}</strong>
                  <span className="kpi-sub">Biên lợi nhuận gộp: <strong>{k.grossMarginPct}%</strong></span>
                </article>
                <article className="kpi-card">
                  <p className="kpi-label">Giá vốn hàng bán (COGS)</p>
                  <strong className="kpi-value">{formatMoney(k.cogs)}</strong>
                  <span className="kpi-sub">Giảm giá toàn kỳ: {formatMoney(k.discountAmount)}</span>
                </article>
                <article className="kpi-card">
                  <p className="kpi-label">Giá trị đơn TB (AOV)</p>
                  <strong className="kpi-value">{formatMoney(k.aov)}</strong>
                  <span className="kpi-sub">Trên mỗi đơn hoàn tất</span>
                </article>
                <article className={`kpi-card ${k.cancelRatePct >= 5 ? 'kpi-danger' : ''}`}>
                  <p className="kpi-label">Tỷ lệ hủy / hoàn trả</p>
                  <strong className="kpi-value">{k.cancelRatePct}%</strong>
                  <span className="kpi-sub">
                    Hủy: {num(k.cancelledOrders)} · Hoàn: {num(k.returnedOrders)} / {num(k.totalOrders)} đơn
                  </span>
                </article>
              </div>

              <div className="dash-grid-asymmetric">
                <section className="bi-card">
                  <h3>Xu hướng Doanh thu thuần &amp; Lợi nhuận gộp theo tháng</h3>
                  <p className="dash-card-sub">Dữ liệu FactSales kết nối DimDate — di chuột để xem biên lợi nhuận từng tháng</p>
                  <DualLineChart rows={dw.monthly} />
                </section>

                <section className="bi-card">
                  <h3>Hiệu quả theo Chi nhánh (DimStore)</h3>
                  <p className="dash-card-sub">So sánh doanh thu, tỷ trọng đóng góp và biên lợi nhuận gộp</p>
                  <HorizontalRankChart
                    rows={(dw.branches || []).map((b) => {
                      const rev = Number(b.revenue || 0);
                      const prof = Number(b.profit || 0);
                      const margin = rev > 0 ? ((prof / rev) * 100).toFixed(1) : '0.0';
                      return {
                        name: `${b.code} · ${b.name}`,
                        sub: `${num(b.orders)} đơn · Biên LN ${margin}%`,
                        value: rev,
                      };
                    })}
                    formatValue={(v) => formatMoney(v)}
                    showShare
                  />
                </section>
              </div>
            </>
          )}

          {/* TAB 2: PRODUCTS, PEAK HOURS, CHANNELS */}
          {tab === 'products' && !isWarehouseMgr && (
            <>
              <div className="dash-grid">
                <section className="bi-card">
                  <h3>Top 8 sản phẩm đóng góp doanh thu &amp; lợi nhuận cao nhất</h3>
                  <p className="dash-card-sub">FactSales × DimProduct (đơn vị tính giữ nguyên theo từng SKU)</p>
                  <HorizontalRankChart
                    rows={(dw.topProducts || []).map((p) => ({
                      name: `${p.sku} · ${p.name}`,
                      sub: `Lãi gộp ${formatMoney(p.profit)} · ${num(p.quantity)} ${p.unit || ''}`,
                      value: Number(p.revenue || 0),
                    }))}
                    formatValue={(v) => formatMoney(v)}
                  />
                </section>

                <section className="bi-card">
                  <h3>Doanh thu theo Nhóm sản phẩm chính (MainGroup)</h3>
                  <p className="dash-card-sub">Cơ cấu tỷ trọng doanh thu các ngành hàng sữa</p>
                  <HorizontalRankChart
                    rows={(dw.categories || []).map((c) => ({
                      name: c.name,
                      sub: `Lãi gộp ${formatMoney(c.profit)}`,
                      value: Number(c.revenue || 0),
                    }))}
                    formatValue={(v) => formatMoney(v)}
                    showShare
                    accentColor="#157347"
                  />
                </section>
              </div>

              <div className="dash-grid-asymmetric">
                <section className="bi-card">
                  <h3>Phân bổ đơn hàng theo Giờ cao điểm (07h – 21h)</h3>
                  <p className="dash-card-sub">
                    Hỗ trợ quyết định xếp ca nhân viên và chuẩn bị hàng trên kệ theo khung giờ cao điểm sáng (8h–10h) và chiều tối (16h–20h)
                  </p>
                  <VerticalBarChart rows={dw.byHour} valueKey="orders" labelKey="hour" labelSuffix="h" />
                </section>

                <section className="bi-card">
                  <h3>Kênh bán &amp; Phương thức thanh toán</h3>
                  <p className="dash-card-sub">Phân bổ doanh thu theo SalesChannel và PaymentMethod</p>
                  <HorizontalRankChart
                    rows={(dw.byChannel || []).map((c) => ({
                      name: c.name,
                      sub: `${num(c.orders)} đơn`,
                      value: Number(c.revenue || 0),
                    }))}
                    formatValue={(v) => formatMoney(v)}
                    showShare
                  />
                  <div style={{ height: 18 }} />
                  <HorizontalRankChart
                    rows={(dw.byPayment || []).map((p) => ({
                      name: p.name,
                      sub: `${num(p.orders)} đơn`,
                      value: Number(p.revenue || 0),
                    }))}
                    formatValue={(v) => formatMoney(v)}
                    showShare
                    accentColor="#0e7490"
                  />
                </section>
              </div>
            </>
          )}

          {/* TAB 3: CUSTOMERS & EMPLOYEES */}
          {tab === 'people' && !isWarehouseMgr && (
            <div className="dash-grid">
              <section className="bi-card">
                <h3>Tỷ trọng Khách hàng thành viên vs Khách lẻ</h3>
                <p className="dash-card-sub">FactSales × DimCustomer (Khách lẻ đại diện CustomerKey = 0)</p>
                <HorizontalRankChart
                  rows={(dw.customerSplit || []).map((c) => ({
                    name: c.name,
                    sub: `${num(c.orders)} đơn hoàn tất`,
                    value: Number(c.revenue || 0),
                  }))}
                  formatValue={(v) => formatMoney(v)}
                  showShare
                />
              </section>

              <section className="bi-card">
                <h3>Hiệu suất bán hàng theo Nhân viên (DimEmployee)</h3>
                <p className="dash-card-sub">Xếp hạng theo doanh thu thuần và biên lợi nhuận gộp thực tế</p>
                <div className="account-table">
                  <table>
                    <thead>
                      <tr>
                        <th>Nhân viên</th>
                        <th>Chi nhánh</th>
                        <th className="num">Đơn</th>
                        <th className="num">Doanh thu</th>
                        <th className="num">Lãi gộp</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(dw.employees || []).map((e, i) => (
                        <tr key={i}>
                          <td><strong>{e.name}</strong></td>
                          <td>{e.branch}</td>
                          <td className="num">{num(e.orders)}</td>
                          <td className="num"><strong>{formatMoney(e.revenue)}</strong></td>
                          <td className="num">{formatMoney(e.profit)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          )}

          {/* TAB 4: SUPPLY, TRANSFERS & INVENTORY ALERTS */}
          {tab === 'supply' && (
            <>
              <div className="kpi-grid">
                <article className="kpi-card kpi-featured">
                  <p className="kpi-label">Nhập nguồn Kho tổng</p>
                  <strong className="kpi-value">{formatMoney(k.intakeValue)}</strong>
                  <span className="kpi-sub">{num(k.intakeDocs)} phiếu · SL {num(k.intakeUnits)}</span>
                </article>
                <article className="kpi-card">
                  <p className="kpi-label">Cấp hàng xuống Chi nhánh</p>
                  <strong className="kpi-value">{formatMoney(k.transferValue)}</strong>
                  <span className="kpi-sub">{num(k.transferDocs)} phiếu · SL {num(k.transferUnits)} (giá vốn)</span>
                </article>
                <article className="kpi-card">
                  <p className="kpi-label">Tồn kho hiện hành (DW)</p>
                  <strong className="kpi-value">{num(k.onHandQty)}</strong>
                  <span className="kpi-sub">Khả dụng: <strong>{num(k.availableQty)}</strong></span>
                </article>
                <article className={`kpi-card ${k.redAlerts > 0 ? 'kpi-danger' : 'kpi-success'}`}>
                  <p className="kpi-label">Cảnh báo tồn kho (DW)</p>
                  <strong className="kpi-value">{num(k.redAlerts + k.yellowAlerts)}</strong>
                  <span className="kpi-sub">
                    Đỏ: {num(k.redAlerts)} · Vàng: {num(k.yellowAlerts)} · Sắp hết hạn: {num(k.expiring7DaysQty)}
                  </span>
                </article>
              </div>

              <div className="dash-grid">
                <section className="bi-card">
                  <h3>Cân đối Nhập kho tổng – Cấp hàng – Bán ra theo tháng</h3>
                  <p className="dash-card-sub">Tổng hợp từ FactCentralIntake, FactBranchTransfer và FactSales</p>
                  <div className="account-table">
                    <table>
                      <thead>
                        <tr>
                          <th>Tháng</th>
                          <th className="num">Nhập kho tổng</th>
                          <th className="num">Cấp chi nhánh</th>
                          <th className="num">Bán ra</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(dw.monthly || []).slice(-12).map((m) => (
                          <tr key={m.period}>
                            <td><strong>{m.period}</strong></td>
                            <td className="num">{num(m.intake)}</td>
                            <td className="num">{num(m.transferred)}</td>
                            <td className="num">{num(m.sold)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>

                <section className="bi-card">
                  <h3>Danh sách cảnh báo tồn kho từ pbi.vw_InventoryAlerts</h3>
                  <p className="dash-card-sub">Ưu tiên các dòng dưới ngưỡng tối thiểu (Đỏ) hoặc sắp hết hạn</p>
                  <div className="account-table">
                    <table>
                      <thead>
                        <tr>
                          <th>Sản phẩm / Kho</th>
                          <th className="num">Khả dụng</th>
                          <th className="num">Ngưỡng</th>
                          <th>Mức độ</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(dw.inventoryAlerts || []).map((a, idx) => (
                          <tr key={idx}>
                            <td>
                              <strong>{a.sku}</strong> · {a.name}
                              <div className="muted" style={{ fontSize: 11.5 }}>{a.warehouse}</div>
                            </td>
                            <td className="num"><strong>{num(a.available)}</strong></td>
                            <td className="num">{a.minimum != null ? num(a.minimum) : '—'}</td>
                            <td>
                              <StatusBadge tone={a.alertStatus === 'Red' ? 'danger' : 'warning'}>
                                {a.alertStatus === 'Red' ? 'Cần nhập ngay' : 'Gần ngưỡng'}
                              </StatusBadge>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {!(dw.inventoryAlerts || []).length && (
                      <p className="dash-empty" style={{ padding: 16 }}>
                        Không có mặt hàng cảnh báo tồn kho trong phạm vi hiện tại.
                      </p>
                    )}
                  </div>
                </section>
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}
